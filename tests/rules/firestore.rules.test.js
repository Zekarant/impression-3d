// Teste firestore.rules contre l'émulateur Firestore.
// Lancer avec : npm run test:rules   (Java requis, voir README)

import { readFileSync } from 'node:fs';
import { createMockUserToken } from '@firebase/util';
import { describe, it, beforeAll, afterAll, beforeEach, expect, vi } from 'vitest';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, setLogLevel, where, query, orderBy, writeBatch, serverTimestamp,
} from 'firebase/firestore';
import { storage } from '../../src/lib/storage';
import { computeSchedule, publicQueueFields } from '../../src/lib/schedule';
import { planQueueMove } from '../../src/lib/queue-order';
import { recordNotificationDelivery } from '../../src/lib/write-notification-delivery';

const stockContext = vi.hoisted(() => ({ db: null, actors: new WeakMap() }));
vi.mock('../../src/firebase/config', () => ({
  get db() { return stockContext.db; },
  auth: { get currentUser() { return stockContext.actors.get(stockContext.db); } },
  isFirebaseEnabled: true,
}));
vi.mock('../../src/constants/admin', () => ({
  isAdminEmail: email => email === 'colin42660@gmail.com',
}));

const ADMIN_EMAIL = 'colin42660@gmail.com'; // doit correspondre à isAdmin() dans firestore.rules

let env;

beforeAll(async () => {
  setLogLevel('error');
  env = await initializeTestEnvironment({
    projectId: 'demo-impression-rules',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8189,
    },
  });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

// ----- Contextes -----
const anon = () => env.unauthenticatedContext().firestore();
const user = (uid, email = `${uid}@example.com`) => {
  const db = env.authenticatedContext(uid, { email, email_verified: true }).firestore();
  stockContext.actors.set(db, { uid, email, emailVerified: true });
  return db;
};
const ada = () => user('uid_ada', 'ada@example.com');
const bob = () => user('uid_bob', 'bob@example.com');
const admin = () => user('uid_admin', ADMIN_EMAIL);
const fakeAdmin = () =>
  env.authenticatedContext('uid_fake', { email: ADMIN_EMAIL, email_verified: false }).firestore();

const seed = (fn) => env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));

// ----- Données -----
const newRequest = (over = {}, now = Date.now()) => ({
  id: 'r1', createdAt: now, order: now, status: 'pending', ownerNotes: '',
  firstName: 'Ada', lastName: 'Lovelace', partName: 'Engrenage', description: 'Pour une horloge',
  quantity: 1, material: 'pla', colorType: 'mono', color: { name: 'Noir', hex: '#1a1a1a' },
  colors: [], link: '', file: null, estimate: null, volumeCm3: null,
  ownerUid: 'uid_ada', ownerEmail: 'ada@example.com',
  ...over,
});
const seedRequest = (over = {}) =>
  seed((db) => setDoc(doc(db, 'requests', over.id || 'r1'), newRequest(over)));

describe('conservation des demandes', () => {
  const ago = days => Date.now() - days * 86_400_000;
  const file = { fileId: 'private-model', private: true, name: 'model.stl', size: 12 };

  async function seedCleanupRequest(over = {}) {
    await seed(async db => {
      await Promise.all([
        setDoc(doc(db, 'requests', 'r1'), newRequest({ status: 'picked_up', pickedUpAt: ago(100),
          file, hasCompletionPhoto: true, lastMessage: { id: 'm1' }, ...over })),
        setDoc(doc(db, 'privateFiles', file.fileId), { ownerUid: 'uid_ada', chunkCount: 1 }),
        setDoc(doc(db, 'privateFiles', file.fileId, 'chunks', '0'), { i: 0, data: 'data-test' }),
        setDoc(doc(db, 'requests', 'r1', 'messages', 'm1'), { role: 'owner', text: 'message privé' }),
        setDoc(doc(db, 'requests', 'r1', 'photos', 'completion'), { image: 'data-test' }),
      ]);
    });
  }

  it('efface les détails arrivés à échéance et conserve le dossier avec son paiement', async () => {
    await seedCleanupRequest({ paid: true });
    const owner = admin();
    stockContext.db = owner;
    await assertSucceeds(storage.cleanupExpiredRequest('r1', 'details'));
    const result = await getDoc(doc(owner, 'requests', 'r1'));
    expect(result.data()).toMatchObject({ paid: true, status: 'picked_up', file: null, hasCompletionPhoto: false });
    expect(result.data().detailsPurgedAt).toBeTruthy();
    expect(result.data().retentionCleanup).toBeUndefined();
    expect((await getDocs(collection(owner, 'privateFiles', file.fileId, 'chunks'))).empty).toBe(true);
    expect((await getDocs(collection(owner, 'requests', 'r1', 'messages'))).empty).toBe(true);
    expect((await getDoc(doc(owner, 'requests', 'r1', 'photos', 'completion'))).exists()).toBe(false);
    stockContext.db = ada();
    await assertFails(storage.sendMessage('r1', 'requester', 'Nouveau message'));
  });

  it('refuse un effacement anticipé et les tentatives du demandeur', async () => {
    await seedCleanupRequest({ pickedUpAt: ago(10) });
    stockContext.db = admin();
    await expect(storage.cleanupExpiredRequest('r1', 'details')).rejects.toThrow('plus éligible');
    await assertFails(updateDoc(doc(ada(), 'requests', 'r1'), { retentionCleanup: 'details' }));
    await assertFails(deleteDoc(doc(ada(), 'requests', 'r1', 'messages', 'm1')));
  });

  it('reprend une suppression interrompue en effaçant également les sous-documents', async () => {
    await seedCleanupRequest({ retentionCleanup: 'request' });
    const owner = admin();
    stockContext.db = owner;
    await assertSucceeds(storage.cleanupExpiredRequest('r1', 'request'));
    expect((await getDoc(doc(owner, 'requests', 'r1'))).exists()).toBe(false);
    expect((await getDoc(doc(owner, 'privateFiles', file.fileId))).exists()).toBe(false);
    expect((await getDocs(collection(owner, 'privateFiles', file.fileId, 'chunks'))).empty).toBe(true);
    expect((await getDocs(collection(owner, 'requests', 'r1', 'messages'))).empty).toBe(true);
  });
});

describe('demandes facturées', () => {
  const invoice = (year) => ({ number: `F-${year}-001`, issuedAt: Date.UTC(year, 5, 1), amount: 5 });
  const seedInvoiced = (year, over = {}) => seedRequest({ status: 'picked_up', paid: true, paidAmount: 5, invoice: invoice(year), ...over });
  const thisYear = new Date().getUTCFullYear();

  it('refuse leur suppression pendant 10 ans sans rien effacer', async () => {
    await seedInvoiced(thisYear);
    await seed(db => setDoc(doc(db, 'requests', 'r1', 'messages', 'm1'), { role: 'owner', text: 'message' }));
    const owner = admin();
    stockContext.db = owner;
    await expect(storage.deleteRequest('r1')).rejects.toMatchObject({ code: 'invoice-locked' });
    await assertFails(updateDoc(doc(owner, 'requests', 'r1'), { retentionCleanup: 'request' }));
    await assertFails(deleteDoc(doc(owner, 'requests', 'r1')));
    expect((await getDoc(doc(owner, 'requests', 'r1', 'messages', 'm1'))).exists()).toBe(true);
  });

  it('refuse de modifier ou retirer une facture émise', async () => {
    await seedInvoiced(thisYear);
    const ref = doc(admin(), 'requests', 'r1');
    await assertFails(updateDoc(ref, { 'invoice.amount': 1 }));
    await assertFails(updateDoc(ref, { invoice: null }));
    await assertSucceeds(updateDoc(ref, { ownerNotes: 'note' }));
  });

  it('autorise la suppression une fois le délai passé', async () => {
    await seedInvoiced(thisYear - 11);
    stockContext.db = admin();
    await assertSucceeds(storage.deleteRequest('r1'));
  });

  it('émet une facture complète, une seule fois', async () => {
    await seedRequest({ status: 'picked_up', paid: true, paidAmount: 5, paidAt: Date.now(), paymentMethod: 'cash' });
    stockContext.db = admin();
    const seller = { professional: true, siret: '12345678900012', name: 'Test' };
    const issued = await storage.issueInvoice('r1', seller, '1 rue X');
    expect(issued).toMatchObject({ customerAddress: '1 rue X', paymentMethod: 'cash', amount: 5 });
    expect(await storage.issueInvoice('r1', seller, 'autre adresse')).toEqual(issued);
  });

  it('laisse émettre la première facture', async () => {
    await seedRequest({ status: 'picked_up', paid: true, paidAmount: 5 });
    await assertSucceeds(updateDoc(doc(admin(), 'requests', 'r1'), { invoice: invoice(thisYear) }));
  });
});

describe('suivi des notifications', () => {
  const delivery = (db, id = 'r1') => doc(db, 'requests', id, 'notificationDelivery', 'ready_email');
  const record = {
    event: 'ready', channel: 'email', version: 'audit-1:0', attemptId: 'a'.repeat(36), status: 'failed',
  };

  it('finalise les écritures REST et relance un seul canal après son échec', async () => {
    await seedRequest({ status: 'quoted' });
    const project = 'demo-impression-rules';
    const requestUrl = `http://127.0.0.1:8189/v1/projects/${project}/databases/(default)/documents/requests/r1`;
    const token = createMockUserToken({
      sub: 'uid_admin', email: ADMIN_EMAIL, email_verified: true,
    }, project);
    const base = { requestUrl, headers: { Authorization: `Bearer ${token}` }, event: 'quote_sent', version: 'audit-1:0' };
    const outcomes = await Promise.all([
      recordNotificationDelivery({ ...base, channel: 'email', send: async () => 'sent' }),
      recordNotificationDelivery({ ...base, channel: 'push', send: async () => 'failed' }),
    ]);
    expect(outcomes).toEqual([{ status: 'sent', journalError: false }, { status: 'failed', journalError: false }]);
    const owner = admin();
    const pushRef = doc(owner, 'requests', 'r1', 'notificationDelivery', 'quote_sent_push');
    const emailRef = doc(owner, 'requests', 'r1', 'notificationDelivery', 'quote_sent_email');
    const previous = (await getDoc(pushRef)).data();
    const email = (await getDoc(emailRef)).data();
    expect(previous.status).toBe('failed');
    expect(email.status).toBe('sent');
    const retry = await recordNotificationDelivery({
      ...base, channel: 'push', retry: { attemptId: previous.attemptId }, send: async () => 'sent',
    });
    expect(retry).toEqual({ status: 'sent', journalError: false });
    expect((await getDoc(pushRef)).data().status).toBe('sent');
    expect((await getDoc(emailRef)).data()).toEqual(email);
  });

  it('réserve la lecture et les écritures à l’admin et refuse les données supplémentaires', async () => {
    await seedRequest({ status: 'completed' });
    const owner = admin();
    const payload = { ...record, attemptedAt: serverTimestamp() };
    await assertFails(setDoc(delivery(owner), { ...payload, recipient: 'ada@example.com' }));
    await assertFails(setDoc(delivery(owner, 'absent'), payload));
    await assertSucceeds(setDoc(delivery(owner), payload));
    expect((await assertSucceeds(getDoc(delivery(owner)))).data().status).toBe('failed');
    for (const other of [ada(), bob(), anon(), fakeAdmin()]) {
      await assertFails(getDoc(delivery(other)));
      await assertFails(setDoc(delivery(other), payload));
    }
    await assertFails(deleteDoc(delivery(owner)));
    stockContext.db = owner;
    await assertSucceeds(storage.deleteRequest('r1'));
    expect((await assertSucceeds(getDoc(delivery(owner)))).exists()).toBe(false);
  });
});

function writeRequest(db, request, id = request.id) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'requests', id), request);
  batch.set(doc(db, 'publicQueue', id), publicQueueFields(request));
  return batch.commit();
}

const historyRef = (db, id) => collection(db, 'requests', id, 'statusHistory');

describe('fiche d’impression privée', () => {
  const recipe = (db, id) => doc(db, 'requests', id, 'printRecipes', 'settings');
  const settings = { profile: 'K2 PLA 0,20 mm', settings: 'Orientation à plat, 3 parois.' };

  it('réserve la fiche à l’admin et la retrouve sur les réimpressions du même demandeur', async () => {
    const owner = admin();
    const requester = ada();
    const finished = newRequest({
      id: 'first', status: 'picked_up', filamentUsed: [{ spoolId: 's1', spoolName: 'PLA noir', grams: 32 }],
    });
    await assertSucceeds(writeRequest(owner, finished));
    stockContext.db = owner;
    await expect(storage.savePrintRecipe(finished.id, settings, 0)).resolves.toMatchObject({
      ...settings, filament: '32 g · PLA noir', revision: 1,
    });
    await assertFails(setDoc(recipe(owner, finished.id), { ...settings, filament: '', revision: 2, extra: true }));
    for (const other of [requester, bob(), anon(), fakeAdmin()]) {
      await assertFails(getDoc(recipe(other, finished.id)));
      await assertFails(setDoc(recipe(other, finished.id), { ...settings, filament: '', revision: 2 }));
    }

    const repeated = newRequest({ id: 'second', repeatOf: finished.id });
    await assertSucceeds(writeRequest(requester, repeated));
    await assertFails(updateDoc(doc(requester, 'requests', repeated.id), { repeatOf: 'somewhere' }));
    expect((await getDoc(doc(anon(), 'publicQueue', repeated.id))).data()).toEqual(publicQueueFields(repeated));
    expect((await getDoc(doc(anon(), 'publicQueue', repeated.id))).data()).not.toHaveProperty('repeatOf');
    await assertSucceeds(changeRequest(owner, repeated.id, { status: 'completed' }));
    const third = newRequest({ id: 'third', repeatOf: repeated.id });
    await assertSucceeds(writeRequest(requester, third));
    expect((await storage.loadPrintRecipe(third)).previous).toMatchObject({ ...settings, filament: '32 g · PLA noir' });

    const changed = { profile: 'K2 PLA 0,16 mm', settings: '4 parois' };
    await expect(storage.savePrintRecipe(repeated.id, changed, 0)).resolves.toMatchObject(changed);
    expect((await storage.loadPrintRecipe(third)).previous).toMatchObject(changed);
    await expect(storage.savePrintRecipe(repeated.id, settings, 0)).rejects.toThrow('La fiche a changé');
    await assertSucceeds(storage.deleteRequest(finished.id));
    expect((await getDoc(recipe(owner, finished.id))).exists()).toBe(false);
  });

  it('rejette une origine étrangère, absente ou autoréférente', async () => {
    await seedRequest({ id: 'other', ownerUid: 'uid_bob', status: 'picked_up' });
    const requester = ada();
    for (const repeatOf of ['other', 'absent', 'clone', 'requests/other']) {
      await assertFails(writeRequest(requester, newRequest({ id: 'clone', repeatOf })));
    }
  });
});

async function changeRequest(db, id, patch, auditOverrides = {}) {
  const current = (await getDoc(doc(admin(), 'requests', id))).data();
  const batch = writeBatch(db);
  const actor = stockContext.actors.get(db);
  if (actor && patch.status && patch.status !== current.status) {
    const entry = doc(historyRef(db, id));
    batch.set(entry, {
      from: current.status, to: patch.status, actorUid: actor.uid, actorEmail: actor.email,
      actorRole: actor.email === ADMIN_EMAIL ? 'admin' : 'requester', changedAt: serverTimestamp(),
      ...auditOverrides,
    });
    patch = { ...patch, lastStatusChangeId: entry.id };
  }
  batch.update(doc(db, 'requests', id), patch);
  batch.set(doc(db, 'publicQueue', id), publicQueueFields({ ...current, ...patch }));
  return batch.commit();
}

describe('requests', () => {
  it('lecture réservée à l’auteur et au propriétaire, liste filtrée par compte', async () => {
    await seedRequest();
    await seedRequest({ id: 'r2', ownerUid: 'uid_bob' });
    await assertFails(getDoc(doc(anon(), 'requests', 'r1')));
    await assertFails(getDoc(doc(bob(), 'requests', 'r1')));
    await assertFails(getDocs(collection(anon(), 'requests')));
    await assertFails(getDocs(collection(ada(), 'requests')));
    await assertSucceeds(getDoc(doc(ada(), 'requests', 'r1')));
    await assertSucceeds(getDoc(doc(admin(), 'requests', 'r1')));
    const mine = await assertSucceeds(getDocs(query(collection(ada(), 'requests'), where('ownerUid', '==', 'uid_ada'))));
    expect(mine.docs.map(d => d.id)).toEqual(['r1']);
    await assertFails(getDocs(query(collection(ada(), 'requests'), where('ownerUid', '==', 'uid_bob'))));
  });

  it('un utilisateur connecté peut créer sa propre demande', async () => {
    await assertSucceeds(writeRequest(ada(), newRequest()));
  });

  it('… avec ownerEmail nul', async () => {
    await assertSucceeds(writeRequest(ada(), newRequest({ ownerEmail: null })));
  });

  it('un visiteur non connecté ne peut pas créer', async () => {
    await assertFails(writeRequest(anon(), newRequest()));
  });

  it('on ne peut pas créer une demande au nom de quelqu\'un d\'autre', async () => {
    await assertFails(writeRequest(bob(), newRequest({ ownerUid: 'uid_ada' })));
  });

  it('on ne peut pas usurper l\'email de quelqu\'un d\'autre', async () => {
    await assertFails(writeRequest(ada(), newRequest({ ownerEmail: 'bob@example.com' })));
  });

  it('une création doit être « pending » et sans note du propriétaire', async () => {
    await assertFails(writeRequest(ada(), newRequest({ status: 'accepted' })));
    await assertFails(writeRequest(ada(), newRequest({ status: 'completed' })));
    await assertFails(writeRequest(ada(), newRequest({ ownerNotes: 'validé' })));
  });

  it('refuse les champs inattendus (pas de champs libres ni d\'élévation)', async () => {
    await assertFails(writeRequest(ada(), newRequest({ isAdmin: true })));
    await assertFails(writeRequest(ada(), newRequest({ printStartedAt: 1 })));
    await assertFails(writeRequest(ada(), newRequest({ filamentUsed: [] })));
  });

  it('l\'id du document doit correspondre au champ id', async () => {
    await assertFails(writeRequest(ada(), newRequest({ id: 'r1' }), 'r2'));
  });

  it('borne la taille des champs et la quantité', async () => {
    await assertFails(writeRequest(ada(), newRequest({ description: 'x'.repeat(5001) })));
    await assertFails(writeRequest(ada(), newRequest({ partName: 'x'.repeat(201) })));
    await assertFails(writeRequest(ada(), newRequest({ quantity: 0 })));
    await assertFails(writeRequest(ada(), newRequest({ quantity: 1.5 })));
    await assertFails(writeRequest(admin(), newRequest({ quantity: 1.5 })));
    await assertFails(writeRequest(ada(), newRequest({ quantity: 1001 })));
    await assertFails(writeRequest(ada(), newRequest({ quantity: '2' })));
  });

  it('personne d\'autre que le propriétaire ne modifie ni ne supprime', async () => {
    await seedRequest();
    for (const db of [anon(), ada(), bob(), fakeAdmin()]) {
      await assertFails(updateDoc(doc(db, 'requests', 'r1'), { status: 'accepted' }));
      await assertFails(deleteDoc(doc(db, 'requests', 'r1')));
    }
  });

  it('l\'auteur ne peut pas valider sa propre demande', async () => {
    await seedRequest();
    await assertFails(updateDoc(doc(ada(), 'requests', 'r1'), { status: 'printing' }));
    await assertFails(writeRequest(ada(), newRequest({ status: 'completed' })));
  });

  describe('annulation par l\'auteur', () => {
    const cancel = (db, id = 'r1') => changeRequest(db, id, { status: 'cancelled' });

    it('l\'auteur annule sa demande en attente', async () => {
      await seedRequest();
      await assertSucceeds(cancel(ada()));
    });

    it('… ou validée (il peut refuser le prix annoncé) tant que l\'impression n\'a pas commencé', async () => {
      await seedRequest({ status: 'accepted' });
      await assertSucceeds(cancel(ada()));
    });

    it('refusé une fois l\'impression lancée, terminée ou la demande refusée', async () => {
      for (const status of ['printing', 'completed', 'picked_up', 'rejected', 'cancelled']) {
        await seedRequest({ id: `r_${status}`, status });
        await assertFails(cancel(ada(), `r_${status}`));
      }
    });

    it('refusé pour un autre utilisateur ou un visiteur', async () => {
      await seedRequest();
      await assertFails(cancel(bob()));
      await assertFails(cancel(anon()));
    });

    it('le seul changement permis est status → « cancelled »', async () => {
      await seedRequest();
      const ref = (db) => doc(db, 'requests', 'r1');
      await assertFails(updateDoc(ref(ada()), { status: 'accepted' }));
      await assertFails(updateDoc(ref(ada()), { status: 'printing' }));
      await assertFails(updateDoc(ref(ada()), { status: 'completed' }));
      await assertFails(updateDoc(ref(ada()), { status: 'rejected' }));
      await assertFails(updateDoc(ref(ada()), { status: 'cancelled', ownerNotes: 'hop' }));
      await assertFails(updateDoc(ref(ada()), { status: 'cancelled', ownerUid: 'uid_bob' }));
      await assertFails(updateDoc(ref(ada()), { status: 'cancelled', order: 0 }));
      await assertFails(updateDoc(ref(ada()), { partName: 'autre' }));
    });

    it('une demande annulée ne peut pas être « réactivée » par son auteur', async () => {
      await seedRequest();
      await assertSucceeds(cancel(ada()));
      await assertFails(updateDoc(doc(ada(), 'requests', 'r1'), { status: 'pending' }));
      await assertFails(updateDoc(doc(ada(), 'requests', 'r1'), { status: 'accepted' }));
    });

    it('l\'auteur ne peut toujours pas supprimer', async () => {
      await seedRequest();
      await assertFails(deleteDoc(doc(ada(), 'requests', 'r1')));
    });

    it('le propriétaire peut toujours traiter une demande annulée', async () => {
      await seedRequest({ status: 'cancelled' });
      await assertSucceeds(deleteDoc(doc(admin(), 'requests', 'r1')));
    });
  });

  describe('réponse au devis (statut « quoted »)', () => {
    const ref = (db, id = 'r1') => doc(db, 'requests', id);
    const quote = { total: 5.63, grams: 45, hours: 3, source: 'quote' };

    it('l\'auteur accepte le prix : quoted → accepted', async () => {
      await seedRequest({ status: 'quoted', estimate: quote });
      await assertSucceeds(changeRequest(ada(), 'r1', { status: 'accepted' }));
    });

    it('l\'auteur refuse le prix : quoted → cancelled', async () => {
      await seedRequest({ status: 'quoted', estimate: quote });
      await assertSucceeds(changeRequest(ada(), 'r1', { status: 'cancelled' }));
    });

    it('l\'acceptation ne passe que depuis « quoted »', async () => {
      for (const status of ['pending', 'rejected', 'cancelled', 'completed']) {
        await seedRequest({ id: `r_${status}`, status });
        await assertFails(updateDoc(ref(ada(), `r_${status}`), { status: 'accepted' }));
      }
    });

    it('l\'auteur ne peut pas changer le prix ni autre chose en répondant', async () => {
      await seedRequest({ status: 'quoted', estimate: quote });
      await assertFails(updateDoc(ref(ada()), { status: 'accepted', estimate: { ...quote, total: 0 } }));
      await assertFails(updateDoc(ref(ada()), { status: 'printing' }));
      await assertFails(updateDoc(ref(ada()), { estimate: { ...quote, total: 0 } }));
    });

    it('un autre utilisateur ou un visiteur ne répond pas à sa place', async () => {
      await seedRequest({ status: 'quoted', estimate: quote });
      await assertFails(updateDoc(ref(bob()), { status: 'accepted' }));
      await assertFails(updateDoc(ref(anon()), { status: 'accepted' }));
      await assertFails(updateDoc(ref(bob()), { status: 'cancelled' }));
    });

    it('réserve la publication du devis officiel au serveur', async () => {
      await seedRequest({ estimate: { total: 1, source: 'volume' } });
      await assertFails(changeRequest(admin(), 'r1', { status: 'quoted', quote, quotedAt: 150 }));
      await assertFails(changeRequest(admin(), 'r1', { status: 'quoted', estimate: quote }));
      await assertFails(writeRequest(ada(), newRequest({ id: 'foreign-quote', quote })));
      await assertFails(writeRequest(ada(), newRequest({ id: 'legacy-quote', estimate: quote })));
    });

    it('l\'auteur ne peut pas s\'auto-envoyer un devis', async () => {
      await seedRequest();
      await assertFails(updateDoc(ref(ada()), { status: 'quoted', estimate: quote }));
    });
  });

  it('le propriétaire modifie et supprime', async () => {
    await seedRequest();
    await assertSucceeds(changeRequest(admin(), 'r1', { status: 'accepted', ownerNotes: 'ok' }));
    await assertSucceeds(deleteDoc(doc(admin(), 'requests', 'r1')));
  });

  it('réserve la modification du paiement au propriétaire et sa lecture au demandeur', async () => {
    await seedRequest({ status: 'completed', estimate: { source: 'quote', total: 5.63 } });
    const payment = { paid: true, paidAmount: 5.63, paidAt: 100, paymentMethod: 'cash' };
    await assertFails(updateDoc(doc(ada(), 'requests', 'r1'), payment));
    await assertSucceeds(updateDoc(doc(admin(), 'requests', 'r1'), payment));
    expect((await assertSucceeds(getDoc(doc(ada(), 'requests', 'r1')))).data()).toMatchObject(payment);
    await assertFails(getDoc(doc(bob(), 'requests', 'r1')));
    await assertFails(getDoc(doc(anon(), 'requests', 'r1')));
  });

  it('n’encaisse que le montant du devis officiel, sur une pièce terminée', async () => {
    const quote = { source: 'quote', total: 5.63, hours: 2 };
    const payment = (over = {}) => ({ paid: true, paidAmount: 5.63, paidAt: 100, paymentMethod: 'cash', ...over });
    const pay = (id, patch) => updateDoc(doc(admin(), 'requests', id), patch);
    await seedRequest({ id: 'p1', status: 'completed', quote, quotedAt: 150 });
    await assertFails(pay('p1', payment({ paidAmount: 0.01 })));
    await assertFails(pay('p1', payment({ paymentMethod: 'crypto' })));
    await assertFails(pay('p1', payment({ paidAmount: -5.63 })));
    await assertSucceeds(pay('p1', payment()));
    // Changer seulement le mode garde le montant ; annuler remet tout à zéro.
    await assertSucceeds(pay('p1', payment({ paymentMethod: 'card' })));
    await assertSucceeds(pay('p1', { paid: false, paidAt: null, paymentMethod: null, paidAmount: null }));

    await seedRequest({ id: 'p2', status: 'accepted', quote, quotedAt: 150 });
    await assertFails(pay('p2', payment()));
    // Sans devis officiel, l'estimation du demandeur ne vaut pas montant dû.
    await seedRequest({ id: 'p3', status: 'completed', estimate: { source: 'volume', total: 5.63 } });
    await assertFails(pay('p3', payment()));
  });

  it('borne le montant de l’estimation indicative envoyée par le demandeur', async () => {
    for (const total of [-1, 10_001, 'gratuit']) {
      await assertFails(writeRequest(ada(), newRequest({ id: `e${String(total).length}`, estimate: { total, source: 'volume' } })));
    }
    await assertSucceeds(writeRequest(ada(), newRequest({ id: 'e_ok', estimate: { total: 12.5, source: 'volume' } })));
  });

  it('le propriétaire peut aussi créer (ex. migration)', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'requests', 'r9'), newRequest({ id: 'r9', status: 'accepted', ownerUid: 'autre' })));
  });
});

describe('alertes au propriétaire déclenchées par le demandeur', () => {
  const alert = (db, id, requestId = 'r1') => doc(db, 'requests', requestId, 'ownerAlerts', id);

  it('le demandeur réserve chaque alerte une seule fois, sans pouvoir la rejouer', async () => {
    await seedRequest();
    await assertSucceeds(setDoc(alert(ada(), 'new'), { event: 'new' }));
    await assertFails(setDoc(alert(ada(), 'new'), { event: 'new' }));
    await assertFails(deleteDoc(alert(ada(), 'new')));
    await assertSucceeds(getDoc(alert(ada(), 'new')));
    await assertSucceeds(setDoc(alert(ada(), 'quote_answered-150-accepted'), { event: 'quote_answered' }));
  });

  it('refuse les autres utilisateurs et les identifiants ou contenus inattendus', async () => {
    await seedRequest();
    await assertFails(setDoc(alert(bob(), 'new'), { event: 'new' }));
    await assertFails(getDoc(alert(bob(), 'new')));
    await assertFails(setDoc(alert(ada(), 'new-2'), { event: 'feedback' }));
    await assertFails(setDoc(alert(ada(), 'ready'), { event: 'ready' }));
    await assertFails(setDoc(alert(ada(), 'new'), { event: 'new', extra: true }));
  });
});

describe('journal d’audit des statuts', () => {
  it('horodate la confirmation du devis correspondant sans publier les conditions', async () => {
    const request = newRequest({ status: 'quoted', quotedAt: Date.now() - 60_000,
      estimate: { source: 'quote', total: 5.63, order: { pickupBy: '2027-01-03', terms: 'Texte du devis' } },
    });
    await seedRequest(request);
    const requester = ada();
    await assertFails(changeRequest(requester, request.id, { status: 'accepted' }));
    await assertFails(changeRequest(requester, request.id, {
      status: 'accepted', quoteAcceptance: { quotedAt: request.quotedAt + 1, acceptedAt: serverTimestamp() },
    }));
    stockContext.db = requester;
    await assertSucceeds(storage.updateRequest(request.id, { status: 'accepted' }, request));
    const accepted = (await getDoc(doc(requester, 'requests', request.id))).data();
    expect(accepted.quoteAcceptance.quotedAt).toBe(request.quotedAt);
    expect(accepted.quoteAcceptance.acceptedAt.toMillis()).toBeGreaterThan(request.quotedAt);
    expect(accepted.estimate).toEqual(request.estimate);
    const published = (await getDoc(doc(anon(), 'publicQueue', request.id))).data();
    expect(published).not.toHaveProperty('quoteAcceptance');
    expect(published).not.toHaveProperty('estimate');
  });

  it('enregistre les actions du propriétaire et du demandeur avec le compte réel et l’heure serveur', async () => {
    const request = newRequest();
    await seedRequest(request);
    stockContext.db = admin();
    await storage.updateRequest(request.id, { status: 'accepted' });
    stockContext.db = ada();
    await storage.updateRequest(request.id, { status: 'cancelled' });
    stockContext.db = admin();
    await storage.updateRequest(request.id, { urgent: true });

    const history = historyRef(admin(), request.id);
    const entries = (await getDocs(query(history, orderBy('changedAt')))).docs;
    expect(entries.map(entry => entry.data())).toMatchObject([
      { from: 'pending', to: 'accepted', actorUid: 'uid_admin', actorEmail: ADMIN_EMAIL, actorRole: 'admin' },
      { from: 'accepted', to: 'cancelled', actorUid: 'uid_ada', actorEmail: 'ada@example.com', actorRole: 'requester' },
    ]);
    expect(entries.every(entry => entry.data().changedAt.toMillis() > 0)).toBe(true);
    const published = (await getDoc(doc(anon(), 'publicQueue', request.id))).data();
    expect(published).not.toHaveProperty('lastStatusChangeId');
    expect(published.status).toBe('cancelled');

    for (const viewer of [ada(), bob(), anon()]) {
      await assertFails(getDocs(historyRef(viewer, request.id)));
      await assertFails(getDoc(doc(historyRef(viewer, request.id), entries[0].id)));
    }
    await assertFails(updateDoc(entries[0].ref, { actorRole: 'requester' }));
    await assertFails(deleteDoc(entries[0].ref));

    await storage.deleteRequest(request.id);
    expect((await getDocs(history)).empty).toBe(true);
  });

  it('bloque une modification de statut sans entrée et les entrées incohérentes', async () => {
    await seedRequest();
    await assertFails(updateDoc(doc(admin(), 'requests', 'r1'), { status: 'quoted' }));
    await assertFails(changeRequest(ada(), 'r1', { status: 'cancelled' }, { actorRole: 'admin' }));
    await assertFails(changeRequest(ada(), 'r1', { status: 'cancelled' }, { actorUid: 'uid_bob' }));
    await assertFails(changeRequest(ada(), 'r1', { status: 'cancelled' }, { actorEmail: 'bob@example.com' }));
    await assertFails(changeRequest(ada(), 'r1', { status: 'cancelled' }, { from: 'accepted' }));
    await assertFails(changeRequest(ada(), 'r1', { status: 'cancelled' }, { changedAt: 1 }));
    await assertFails(setDoc(doc(historyRef(admin(), 'r1')), {
      from: 'pending', to: 'quoted', actorUid: 'uid_admin', actorEmail: ADMIN_EMAIL,
      actorRole: 'admin', changedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(admin(), 'requests', 'r1'), { lastStatusChangeId: 'entry' }));
    expect((await getDoc(doc(admin(), 'requests', 'r1'))).data().status).toBe('pending');
  });
});

describe('retour privé sur impression', () => {
  const feedback = (db, id = 'r1') => doc(db, 'requests', id, 'feedback', 'print');

  it('permet au demandeur d’enregistrer et de corriger un retour après le retrait', async () => {
    const request = newRequest({ status: 'picked_up', hasCompletionPhoto: true });
    await assertSucceeds(writeRequest(admin(), request));
    stockContext.db = ada();
    expect(await storage.loadFeedback(request.id)).toBeNull();
    expect((await storage.withFeedback([request.id])).size).toBe(0);
    await assertSucceeds(storage.saveFeedback(request.id, 4, '  Très bon résultat.  '));
    expect(await storage.loadFeedback(request.id)).toMatchObject({ rating: 4, comment: 'Très bon résultat.' });
    expect(await storage.loadFeedback(request.id)).toMatchObject({ photoConsent: false });
    expect([...await storage.withFeedback([request.id])]).toEqual([request.id]);
    await assertSucceeds(storage.saveFeedback(request.id, 5, '', false, true));
    stockContext.db = admin();
    const saved = await storage.loadFeedback(request.id);
    expect(saved).toMatchObject({ rating: 5, comment: '', photoConsent: true });
    expect(saved.updatedAt).toBeGreaterThan(0);
    const original = (await getDoc(doc(ada(), 'requests', request.id))).data();
    expect(original).toEqual(request);
    expect((await getDoc(doc(anon(), 'publicQueue', request.id))).data()).toEqual(publicQueueFields(request));
  });

  it('réserve la lecture à l’auteur et à l’admin, et la modification à l’auteur', async () => {
    await seedRequest({ status: 'picked_up' });
    const data = { rating: 4, comment: 'Retour privé', updatedAt: serverTimestamp() };
    await assertSucceeds(setDoc(feedback(ada()), data));
    await assertSucceeds(getDoc(feedback(admin())));
    await assertSucceeds(getDoc(feedback(ada())));
    for (const db of [anon(), bob(), fakeAdmin()]) {
      await assertFails(getDoc(feedback(db)));
      await assertFails(getDocs(collection(db, 'requests', 'r1', 'feedback')));
    }
    for (const db of [anon(), bob(), admin()]) await assertFails(setDoc(feedback(db), data));
    await assertFails(deleteDoc(feedback(ada())));
    await assertFails(deleteDoc(feedback(admin())));
  });

  it('refuse un retour avant le retrait, un second document et les données invalides', async () => {
    await seedRequest({ status: 'completed' });
    const review = { rating: 4, comment: '', updatedAt: serverTimestamp() };
    await assertFails(setDoc(feedback(ada()), review));
    await changeRequest(admin(), 'r1', { status: 'picked_up' });
    for (const invalid of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: '4' },
      { comment: 123 }, { comment: 'x'.repeat(1001) }, { updatedAt: 1 }, { isPublic: true }, { shareConsent: 'oui' }, { photoConsent: 1 }]) {
      await assertFails(setDoc(feedback(ada()), { ...review, ...invalid }));
    }
    await assertFails(setDoc(doc(ada(), 'requests', 'r1', 'feedback', 'other'), review));
  });

  it('supprime le retour avec la demande', async () => {
    await seedRequest({ status: 'picked_up' });
    await setDoc(feedback(ada()), { rating: 4, comment: '', updatedAt: serverTimestamp() });
    stockContext.db = admin();
    await assertSucceeds(storage.deleteRequest('r1'));
    expect((await getDoc(feedback(admin()))).exists()).toBe(false);
    await assertFails(getDoc(feedback(ada())));
  });
});

describe('avis publiés sur l’accueil', () => {
  const review = (db, id = 'r1') => doc(db, 'publicReviews', id);
  const published = { rating: 5, comment: 'Parfait', publishedAt: serverTimestamp() };

  async function seedFeedback(shareConsent) {
    await seedRequest({ status: 'picked_up' });
    await seed(db => setDoc(doc(db, 'requests', 'r1', 'feedback', 'print'),
      { rating: 5, comment: 'Parfait', shareConsent, updatedAt: serverTimestamp() }));
  }

  it('publie un retour consenti, lisible par tous sans donnée personnelle', async () => {
    await seedFeedback(true);
    stockContext.db = admin();
    await assertSucceeds(storage.publishReview('r1'));
    const data = (await getDoc(review(anon()))).data();
    expect(Object.keys(data).sort()).toEqual(['comment', 'publishedAt', 'rating']);
    await assertSucceeds(getDocs(collection(anon(), 'publicReviews')));
    stockContext.db = ada();
    expect(await storage.loadFeedback('r1')).toMatchObject({ shareConsent: true, published: true });
  });

  it('sans consentement, ne publie que la note', async () => {
    await seedFeedback(false);
    stockContext.db = admin();
    await assertFails(setDoc(review(admin()), published));
    await assertSucceeds(storage.publishReview('r1'));
    expect((await getDoc(review(anon()))).data()).toMatchObject({ rating: 5, comment: '' });
  });

  it('refuse la publication par un tiers ou avec un contenu modifié', async () => {
    await seedFeedback(true);
    for (const db of [anon(), bob(), fakeAdmin()]) await assertFails(setDoc(review(db), published));
    for (const db of [admin(), ada()]) {
      for (const invalid of [{ rating: 4 }, { comment: 'Autre' }, { publishedAt: 1 }, { firstName: 'Ada' }]) {
        await assertFails(setDoc(review(db), { ...published, ...invalid }));
      }
    }
    await assertFails(setDoc(review(admin(), 'r2'), published));
    await assertSucceeds(setDoc(review(admin()), published));
  });

  it('publie automatiquement à l’enregistrement selon le consentement, et supprime avec la demande', async () => {
    await seedRequest({ status: 'picked_up' });
    stockContext.db = ada();
    await assertSucceeds(storage.saveFeedback('r1', 4, 'Très propre', false));
    expect((await getDoc(review(anon()))).data()).toMatchObject({ rating: 4, comment: '' });
    expect(await storage.loadFeedback('r1')).toMatchObject({ shareConsent: false, published: true });

    await assertSucceeds(storage.saveFeedback('r1', 5, 'Parfait', true));
    expect((await getDoc(review(anon()))).data()).toMatchObject({ rating: 5, comment: 'Parfait' });

    await assertFails(deleteDoc(review(bob())));
    await assertSucceeds(deleteDoc(review(ada())));
    stockContext.db = admin();
    await assertSucceeds(storage.publishReview('r1'));
    await assertSucceeds(storage.deleteRequest('r1'));
    expect((await getDoc(review(anon()))).exists()).toBe(false);
  });
});

describe('avis masqué par le propriétaire', () => {
  const review = (db, id = 'r1') => doc(db, 'publicReviews', id);

  it('publie en une fois les anciens avis, sauf ceux déjà publiés ou masqués', async () => {
    const old = (id, over = {}) => ({ ...newRequest({ id, status: 'picked_up', ...over }) });
    const requests = [old('a1'), old('a2'), old('a3', { reviewHidden: true }), old('a4'), old('a5', { status: 'completed' })];
    await seed(async db => {
      for (const request of requests) await setDoc(doc(db, 'requests', request.id), request);
      for (const [id, shareConsent] of [['a1', false], ['a2', true], ['a3', true], ['a5', true]]) {
        await setDoc(doc(db, 'requests', id, 'feedback', 'print'), { rating: 4, comment: 'Bien', shareConsent, updatedAt: serverTimestamp() });
      }
      await setDoc(doc(db, 'publicReviews', 'a2'), { rating: 4, comment: 'Bien', publishedAt: serverTimestamp() });
    });
    stockContext.db = admin();
    expect(await storage.publishMissingReviews(requests)).toBe(1);
    expect((await getDoc(review(anon(), 'a1'))).data()).toMatchObject({ rating: 4, comment: '' });
    for (const id of ['a3', 'a4', 'a5']) expect((await getDoc(review(anon(), id))).exists()).toBe(false);
    expect(await storage.publishMissingReviews(requests)).toBe(0);
  });

  it('calcule la moyenne des notes publiées pour tous les visiteurs', async () => {
    stockContext.db = anon();
    expect(await storage.loadReviewSummary()).toEqual({ count: 0, average: null });
    await seed(async db => {
      for (const [id, rating] of [['m1', 5], ['m2', 4], ['m3', 4]]) {
        await setDoc(doc(db, 'publicReviews', id), { rating, comment: '', publishedAt: serverTimestamp() });
      }
    });
    const summary = await storage.loadReviewSummary();
    expect(summary.count).toBe(3);
    expect(summary.average).toBeCloseTo(13 / 3);
  });

  it('reste masqué quand son auteur le modifie, jusqu’à ce que l’admin le réaffiche', async () => {
    await seedRequest({ status: 'picked_up' });
    stockContext.db = ada();
    await storage.saveFeedback('r1', 1, 'Nul', true);
    stockContext.db = admin();
    await assertSucceeds(storage.setReviewHidden('r1', true));
    expect((await getDoc(review(anon()))).exists()).toBe(false);

    stockContext.db = ada();
    await assertSucceeds(storage.saveFeedback('r1', 2, 'Toujours nul', true));
    expect((await getDoc(review(anon()))).exists()).toBe(false);
    await assertFails(setDoc(review(ada()), { rating: 2, comment: 'Toujours nul', publishedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(ada(), 'requests', 'r1'), { reviewHidden: false }));

    stockContext.db = admin();
    await assertSucceeds(storage.setReviewHidden('r1', false));
    expect((await getDoc(review(anon()))).data()).toMatchObject({ rating: 2, comment: 'Toujours nul' });
  });
});

describe('ancienne sauvegarde queue/main', () => {
  const legacy = db => doc(db, 'queue', 'main');

  it('n’est supprimable que par l’admin, et seulement après la migration', async () => {
    await seed(db => setDoc(doc(db, 'queue', 'main'), { adminPin: '1234', requests: [] }));
    stockContext.db = admin();
    expect(await storage.hasLegacyBackup()).toBe(false);
    await assertFails(deleteDoc(legacy(admin())));
    await expect(storage.deleteLegacyBackup()).rejects.toThrow();

    await seed(db => setDoc(doc(db, 'config', 'migration'), { migratedAt: 1 }));
    expect(await storage.hasLegacyBackup()).toBe(true);
    for (const db of [anon(), ada(), fakeAdmin()]) await assertFails(deleteDoc(legacy(db)));
    await assertFails(setDoc(legacy(admin()), { adminPin: '0000' }));
    await assertSucceeds(storage.deleteLegacyBackup());
    expect(await storage.hasLegacyBackup()).toBe(false);
  });
});

describe('galerie publique', () => {
  const JPEG = 'data:image/jpeg;base64,/9j/AAAA';
  const photos = { thumb: JPEG, image: JPEG };
  const item = (db, id) => doc(db, 'gallery', id);

  it('laisse l’admin ajouter, modifier et supprimer une photo, lisible par tous', async () => {
    stockContext.db = admin();
    const id = await storage.addGalleryItem({ title: ' Vase ', description: 'PLA soie' }, photos);
    const unsubscribe = await new Promise(resolve => {
      const stop = storage.subscribeGallery(items => {
        if (items.length) { expect(items[0]).toMatchObject({ id, title: 'Vase', description: 'PLA soie', thumb: JPEG }); resolve(stop); }
      });
    });
    unsubscribe();
    await assertSucceeds(getDocs(collection(anon(), 'gallery')));
    await assertSucceeds(getDoc(doc(anon(), 'galleryPhotos', id)));
    await assertSucceeds(storage.updateGalleryItem(id, { title: 'Vase torsadé', description: '' }));
    expect((await getDoc(item(anon(), id))).data()).toMatchObject({ title: 'Vase torsadé', description: '' });
    await assertSucceeds(storage.deleteGalleryItem(id));
    expect((await getDoc(item(anon(), id))).exists()).toBe(false);
    expect((await getDoc(doc(anon(), 'galleryPhotos', id))).exists()).toBe(false);
  });

  it('refuse les écritures des autres, les fiches sans photo et les données invalides', async () => {
    const write = (db, id, data = {}, image = JPEG) => {
      const batch = writeBatch(db);
      batch.set(item(db, id), { title: 'Vase', description: '', thumb: JPEG,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...data });
      if (image !== null) batch.set(doc(db, 'galleryPhotos', id), { image });
      return batch.commit();
    };
    for (const db of [anon(), ada(), fakeAdmin()]) await assertFails(write(db, 'g1'));
    await assertFails(write(admin(), 'g1', {}, null));
    await assertFails(write(admin(), 'g1', {}, 'data:image/png;base64,AAAA'));
    for (const invalid of [{ title: '' }, { title: 'x'.repeat(121) }, { description: 'x'.repeat(2001) },
      { thumb: 'https://example.com/a.jpg' }, { createdAt: 1 }, { requestId: 'r1' }]) {
      await assertFails(write(admin(), 'g1', invalid));
    }
    await assertSucceeds(write(admin(), 'g1'));
    await assertFails(updateDoc(item(ada(), 'g1'), { title: 'Pirate', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(item(admin(), 'g1'), { thumb: 'data:image/jpeg;base64,/9j/BBBB', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(item(ada(), 'g1')));
    await assertFails(deleteDoc(doc(ada(), 'galleryPhotos', 'g1')));
  });
});

describe('suivi des exemplaires imprimés', () => {
  it('protège le compteur privé et empêche deux onglets de compter les mêmes exemplaires', async () => {
    const request = newRequest({ status: 'printing', quantity: 5, printStartedAt: 300 });
    const owner = admin();
    const privateRequest = doc(owner, 'requests', request.id);
    await assertSucceeds(writeRequest(owner, request));
    stockContext.db = owner;

    await assertFails(updateDoc(doc(ada(), 'requests', request.id), { printedQuantity: 2 }));
    await assertFails(updateDoc(privateRequest, { printedQuantity: 6 }));
    await expect(storage.setPrintedQuantity(request, 1.5)).rejects.toThrow('nombre entier');

    const results = await Promise.allSettled([
      storage.setPrintedQuantity(request, 2),
      storage.setPrintedQuantity(request, 2),
    ]);
    expect(results.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find(result => result.status === 'rejected').reason.code).toBe('request-changed');
    expect((await assertSucceeds(getDoc(doc(ada(), 'requests', request.id)))).data().printedQuantity).toBe(2);
    await assertFails(getDoc(doc(bob(), 'requests', request.id)));
    expect((await getDoc(doc(anon(), 'publicQueue', request.id))).data()).toEqual(publicQueueFields(request));
    expect((await getDocs(historyRef(owner, request.id))).empty).toBe(true);
  });

  it('conserve les exemplaires après un échec et décompte le lot à sa clôture', async () => {
    const request = newRequest({ status: 'printing', quantity: 5, printedQuantity: 2, printStartedAt: 300 });
    const owner = admin();
    const privateRequest = doc(owner, 'requests', request.id);
    const spool = doc(owner, 'spools', 's1');
    const readRequest = async () => (await getDoc(privateRequest)).data();
    await assertSucceeds(writeRequest(owner, request));
    stockContext.db = owner;
    await storage.addSpool({ id: 's1', name: 'PLA noir', material: 'pla', colorHex: '#1a1a1a', remainingGrams: 100 });
    await storage.recordPrintOutcome(request, [{ spoolId: 's1', grams: 10 }], true);
    const requeued = await readRequest();
    expect(requeued).toMatchObject({ status: 'accepted', printedQuantity: 2 });
    await assertFails(changeRequest(ada(), request.id, { status: 'cancelled' }));
    await assertFails(updateDoc(doc(ada(), 'requests', request.id), {
      color: { name: 'Blanc', hex: '#ffffff' }, editVersion: 1,
    }));
    await storage.updateRequest(request.id, { status: 'printing', printStartedAt: 700 }, requeued);
    const restarted = await readRequest();
    await storage.setPrintedQuantity(restarted, 4);
    expect((await getDoc(spool)).data().remainingGrams).toBe(90);
    await expect(storage.recordPrintOutcome(restarted, null, false)).rejects.toMatchObject({ code: 'request-changed' });
    const printing = await readRequest();
    await storage.recordPrintOutcome(printing, [{ spoolId: 's1', grams: 50 }], false);
    const ready = await readRequest();
    expect(ready).toMatchObject({ status: 'completed', printedQuantity: 5, filamentUsed: [{ spoolId: 's1', grams: 50 }] });
    expect((await getDoc(spool)).data().remainingGrams).toBe(40);
    await storage.updateRequest(request.id, { status: 'accepted', filamentUsed: [] }, ready);
    expect(await readRequest()).toMatchObject({ status: 'accepted', printedQuantity: 0 });
    expect((await getDoc(spool)).data().remainingGrams).toBe(90);
  });
});

describe('échecs d’impression', () => {
  it('décompte une seule fois et publie le retour en file sans changer la demande ni son devis', async () => {
    const request = newRequest({
      status: 'printing', printStartedAt: 300, order: 10,
      estimate: { total: 5, hours: 2, source: 'quote' }, quotedAt: 150,
    });
    await seedRequest(request);
    stockContext.db = admin();
    await storage.addSpool({ id: 's1', name: 'PLA noir', remainingGrams: 7, colorHex: '#1a1a1a', material: 'pla' });
    const rows = [{ spoolId: 's1', grams: '7' }];
    const outcomes = await Promise.allSettled([
      storage.recordPrintOutcome(request, rows, true),
      storage.recordPrintOutcome(request, rows, true),
    ]);
    expect(outcomes.map(outcome => outcome.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(outcomes.find(outcome => outcome.status === 'rejected').reason.code).toBe('request-changed');
    expect((await getDoc(doc(admin(), 'spools', 's1'))).data().remainingGrams).toBe(0);
    expect((await getDoc(doc(anon(), 'config', 'public'))).data().stockColors).toEqual({});
    expect((await getDocs(collection(admin(), 'requests'))).size).toBe(1);
    expect((await getDoc(doc(admin(), 'requests', request.id))).data()).toMatchObject({
      status: 'accepted', printStartedAt: null, estimate: request.estimate, quotedAt: 150, order: 10,
      failedAttempts: [expect.objectContaining({ grams: 7 })],
    });
    const publicEntry = (await getDoc(doc(anon(), 'publicQueue', request.id))).data();
    expect(publicEntry).toMatchObject({ status: 'accepted', printStartedAt: null, durationHours: 2 });
    expect(publicEntry).not.toHaveProperty('failedAttempts');
    const journal = await getDocs(historyRef(admin(), request.id));
    expect(journal.docs.map(entry => entry.data())).toMatchObject([{ from: 'printing', to: 'accepted' }]);
  });

  it('un auteur ne peut pas déclarer un échec sur sa propre demande', async () => {
    const request = newRequest({ status: 'printing', printStartedAt: 300 });
    await seedRequest(request);
    await assertFails(changeRequest(ada(), request.id, {
      status: 'accepted', printStartedAt: null, failedAttempts: [{ failedAt: 500, grams: 10 }],
    }));
  });
});

describe('modification d’une demande', () => {
  const white = { name: 'Blanc', hex: '#ffffff' };
  const price = { total: 5, hours: 2, source: 'quote' };

  it('une nouvelle couleur monochrome garde le devis et le passage en file', async () => {
    const request = newRequest({ status: 'accepted', estimate: price, quotedAt: 10 });
    await seedRequest(request);
    stockContext.db = ada();
    await assertSucceeds(storage.editRequest(request, { color: white }));
    expect((await getDoc(doc(ada(), 'requests', 'r1'))).data()).toMatchObject({
      status: 'accepted', estimate: price, quotedAt: 10, color: white, editVersion: 1,
    });
    expect((await getDoc(doc(anon(), 'publicQueue', 'r1'))).data()).toMatchObject({
      status: 'accepted', durationHours: 2,
    });
  });

  it('un changement de quantité, modèle ou palette invalide le devis et la position', async () => {
    const colors = [{ name: 'Noir', hex: '#1a1a1a' }, white];
    const fixtures = [
      { id: 'r-quantity', status: 'quoted', changes: { quantity: 3 } },
      { id: 'r-link', status: 'accepted', changes: { link: 'https://example.test/piece' } },
      { id: 'r-colors', status: 'quoted', colorType: 'multi', color: null, colors, changes: { colors: [...colors].reverse() } },
    ];
    stockContext.db = ada();
    for (const { changes, ...over } of fixtures) {
      const request = newRequest({ ...over, estimate: price, quotedAt: 10, volumeCm3: 20 });
      await seedRequest(request);
      await assertSucceeds(storage.editRequest(request, changes));
      expect((await getDoc(doc(ada(), 'requests', request.id))).data()).toMatchObject({
        ...changes, status: 'pending', estimate: null, volumeCm3: null, quotedAt: null, editVersion: 1,
      });
      expect((await getDoc(doc(anon(), 'publicQueue', request.id))).data()).toMatchObject({
        status: 'pending', durationHours: null,
      });
      await expect(storage.updateRequest(request.id, { status: 'accepted' }, request))
        .rejects.toMatchObject({ code: 'request-changed' });
    }
  });

  it('permet de remplacer son fichier mais protège le prix, les fichiers et les champs privés', async () => {
    const request = newRequest({ status: 'quoted', estimate: price, quotedAt: 10 });
    await seedRequest(request);
    await seed(async (db) => {
      await setDoc(doc(db, 'privateFiles', 'new-file'), { ownerUid: 'uid_ada', name: 'new.stl' });
      await setDoc(doc(db, 'privateFiles', 'foreign-file'), { ownerUid: 'uid_bob', name: 'private.stl' });
    });
    const replacement = { fileId: 'new-file', private: true, name: 'new.stl', size: 12 };
    const clearQuote = { status: 'pending', estimate: null, quotedAt: null, volumeCm3: null, editVersion: 1 };
    await assertFails(changeRequest(ada(), 'r1', { quantity: 2, editVersion: 1 }));
    await assertFails(changeRequest(ada(), 'r1', { color: white, estimate: { total: 1 }, editVersion: 1 }));
    await assertFails(changeRequest(ada(), 'r1', { color: white, paid: true, editVersion: 1 }));
    await assertFails(changeRequest(ada(), 'r1', { ...clearQuote, quantity: 1001 }));
    await assertFails(changeRequest(ada(), 'r1', { ...clearQuote, quantity: 1.5 }));
    await assertFails(changeRequest(ada(), 'r1', { ...clearQuote, file: { ...replacement, fileId: 'foreign-file' } }));
    await assertFails(changeRequest(bob(), 'r1', { ...clearQuote, quantity: 2 }));

    stockContext.db = ada();
    await assertSucceeds(storage.editRequest(request, { file: replacement }));
    expect((await getDoc(doc(ada(), 'requests', 'r1'))).data()).toMatchObject({ ...clearQuote, file: replacement });
  });

  it('bloque toute modification une fois l’impression lancée', async () => {
    await seedRequest({ status: 'printing' });
    await assertFails(changeRequest(ada(), 'r1', { color: white, editVersion: 1 }));
  });
});

describe('discussion privée d’une demande', () => {
  const thread = (db) => collection(db, 'requests', 'r1', 'messages');

  it('le propriétaire pose une question et l’auteur répond dans le même fil', async () => {
    stockContext.db = ada();
    await storage.addRequest(newRequest());
    stockContext.db = admin();
    await assertSucceeds(storage.sendMessage('r1', 'owner', 'Tu veux un support ?'));
    stockContext.db = ada();
    await assertSucceeds(storage.sendMessage('r1', 'requester', 'Oui.\nMerci !'));

    const messages = await assertSucceeds(getDocs(thread(ada())));
    expect(messages.docs.map(message => message.data().text)).toEqual(expect.arrayContaining([
      'Tu veux un support ?', 'Oui.\nMerci !',
    ]));
    expect(messages.size).toBe(2);
    await assertSucceeds(getDocs(thread(admin())));
    await assertFails(getDocs(thread(anon())));
    await assertFails(getDocs(thread(bob())));
    await assertFails(getDoc(doc(thread(bob()), messages.docs[0].id)));
    const privateRequest = (await getDoc(doc(ada(), 'requests', 'r1'))).data();
    expect(privateRequest).toMatchObject({ status: 'pending', lastMessage: { role: 'requester' } });
    expect((await getDoc(doc(anon(), 'publicQueue', 'r1'))).data()).not.toHaveProperty('lastMessage');

    stockContext.db = admin();
    await storage.deleteRequest('r1');
    expect((await getDocs(thread(admin()))).empty).toBe(true);
    await assertFails(getDocs(thread(ada())));
  });

  it('refuse les messages forgés, hors fil ou dépourvus de contenu', async () => {
    await seedRequest();
    const writeMessage = (db, role, text, { extra = {}, patch = {} } = {}) => {
      const batch = writeBatch(db);
      batch.set(doc(thread(db), 'test-message'), { role, text, sentAt: serverTimestamp(), ...extra });
      batch.update(doc(db, 'requests', 'r1'), {
        lastMessage: { id: 'test-message', role, sentAt: serverTimestamp() },
        ...patch,
      });
      return batch.commit();
    };

    await assertFails(writeMessage(bob(), 'requester', 'Un message'));
    await assertFails(writeMessage(ada(), 'owner', 'Un message'));
    await assertFails(writeMessage(ada(), 'requester', '  \n  '));
    await assertFails(writeMessage(ada(), 'requester', 'x'.repeat(1001)));
    await assertFails(writeMessage(ada(), 'requester', 'Un message', { extra: { senderUid: 'uid_bob' } }));
    await assertFails(writeMessage(ada(), 'requester', 'Un message', { patch: { status: 'printing' } }));
    await assertFails(setDoc(doc(thread(ada()), 'test-message'), { role: 'requester', text: 'Sans index', sentAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(ada(), 'requests', 'r1'), { lastMessage: { id: 'test-message', role: 'requester', sentAt: serverTimestamp() } }));
    await assertSucceeds(writeMessage(ada(), 'requester', 'Une vraie question'));
    await assertFails(updateDoc(doc(thread(ada()), 'test-message'), { text: 'Texte remplacé' }));
    await assertFails(deleteDoc(doc(thread(ada()), 'test-message')));
  });
});

describe('publicQueue', () => {
  it('annule le devis officiel lors d’un changement de quantité, sans permettre son remplacement', async () => {
    const quote = { source: 'quote', total: 5, hours: 2 };
    const request = newRequest({ status: 'quoted', quote, quotedAt: 150, estimate: { total: 1, source: 'volume' } });
    await seedRequest(request);
    await assertFails(changeRequest(admin(), request.id, { quote: { ...quote, total: 1 } }));
    await assertFails(changeRequest(ada(), request.id, { quote: { ...quote, total: 1 } }));
    stockContext.db = ada();
    await storage.editRequest(request, { quantity: 3 });
    expect((await getDoc(doc(ada(), 'requests', request.id))).data()).toMatchObject({
      status: 'pending', quantity: 3, quote: null, estimate: null, quotedAt: null, editVersion: 1,
    });
  });

  it('publie uniquement le statut et les paramètres du délai public', async () => {
    stockContext.db = ada();
    const request = newRequest({ estimate: { hours: 2, total: 15 } });
    await assertFails(setDoc(doc(ada(), 'requests', request.id), request));
    await storage.addRequest(request);
    const entry = doc(anon(), 'publicQueue', request.id);
    expect((await assertSucceeds(getDoc(entry))).data()).toEqual({
      status: 'pending', order: request.order, durationHours: null, printStartedAt: null,
    });
    await assertSucceeds(getDocs(collection(anon(), 'publicQueue')));
    await assertFails(updateDoc(doc(ada(), 'publicQueue', request.id), { status: 'printing' }));
    await assertFails(updateDoc(doc(bob(), 'publicQueue', request.id), { order: request.order }));
    await assertFails(updateDoc(doc(ada(), 'publicQueue', request.id), { ownerEmail: 'ada@example.com' }));
    await assertFails(updateDoc(doc(admin(), 'publicQueue', request.id), { file: { name: 'modèle.stl' } }));

    await seedRequest({ ...request, status: 'quoted', quote: { source: 'quote', hours: 2, total: 5 }, quotedAt: Date.now() });
    stockContext.db = ada();
    await storage.updateRequest(request.id, { status: 'accepted' });
    expect((await getDoc(entry)).data()).toEqual({
      status: 'accepted', order: request.order, durationHours: 2, printStartedAt: null,
    });
    await assertFails(updateDoc(doc(ada(), 'requests', request.id), { status: 'cancelled' }));
    await storage.updateRequest(request.id, { status: 'cancelled' });
    expect((await getDoc(entry)).data().status).toBe('cancelled');

    stockContext.db = admin();
    await storage.deleteRequest(request.id);
    expect((await getDoc(entry)).exists()).toBe(false);
  });

  it('reprend les anciennes demandes et attribue les fichiers historiques non ambigus à leur auteur', async () => {
    await seedRequest({ status: 'printing', order: 1, estimate: { hours: 2 }, printStartedAt: 123,
      file: { fileId: 'legacy', size: 2, name: 'a.stl' } });
    await seed(async (db) => {
      await setDoc(doc(db, 'files', 'legacy'), { name: 'a.stl', chunkCount: 1 });
      await setDoc(doc(db, 'files', 'legacy', 'chunks', '0'), { i: 0, data: 'abc' });
      await setDoc(doc(db, 'files', 'shared'), { name: 'b.stl', chunkCount: 1 });
    });
    await seedRequest({ id: 'legacy-a', file: { fileId: 'shared' } });
    await seedRequest({ id: 'legacy-b', ownerUid: 'uid_bob', file: { fileId: 'shared' } });
    stockContext.db = admin();
    const unsubscribe = storage.subscribe({ admin: true }, () => {});
    try {
      await vi.waitFor(async () => {
        expect((await getDoc(doc(admin(), 'config', 'publicQueueMigration'))).exists()).toBe(true);
        expect((await getDoc(doc(admin(), 'config', 'stock'))).exists()).toBe(true);
      }, { timeout: 8000, interval: 150 });
      expect((await getDoc(doc(anon(), 'publicQueue', 'r1'))).data()).toEqual({
        status: 'printing', order: 1, durationHours: 2, printStartedAt: 123,
      });
      await assertSucceeds(getDoc(doc(ada(), 'files', 'legacy', 'chunks', '0')));
      await assertFails(getDoc(doc(bob(), 'files', 'legacy', 'chunks', '0')));
      await assertFails(getDoc(doc(ada(), 'files', 'shared')));
      await assertFails(getDoc(doc(bob(), 'files', 'shared')));
      await assertSucceeds(getDoc(doc(admin(), 'files', 'shared')));
    } finally {
      unsubscribe();
    }
  });
});

describe('spools', () => {
  it('cumule les réassorts identiques même simultanés et distingue le PETG du PLA', async () => {
    stockContext.db = admin();
    const spool = { name: 'PLA noir', material: 'pla', colorHex: '#1A1A1A', totalGrams: 1000, remainingGrams: 400 };
    await storage.addSpool({ ...spool, id: 'existing' });
    await Promise.all(['new-a', 'new-b'].map(id =>
      storage.addSpool({ ...spool, id, name: 'Recharge', colorHex: '#1a1a1a', remainingGrams: 1000 })));
    await storage.addSpool({ ...spool, id: 'petg', material: 'petg' });
    const stored = await getDocs(collection(admin(), 'spools'));
    expect(stored.docs.map(entry => entry.id)).toEqual(['existing', 'petg']);
    expect(stored.docs[0].data()).toMatchObject({ name: 'PLA noir', totalGrams: 3000, remainingGrams: 2400 });
  });

  it('publie les couleurs par matériau, sans exposer les bobines, et retire les couleurs épuisées', async () => {
    stockContext.db = admin();
    const publicDoc = doc(anon(), 'config', 'public');
    await storage.setConfig({ pricing: { filamentPricePerKg: 25, filamentPricesByMaterial: { petg: 40 } } });
    await storage.addSpool({ id: 's1', material: 'pla', colorHex: '#EA580C', name: 'Bobine privée', remainingGrams: 80 });
    await storage.addSpool({ id: 's2', material: 'pla', colorHex: '#ea580c', remainingGrams: 1 });
    await storage.addSpool({ id: 's3', material: 'petg', colorHex: '#1a1a1a', remainingGrams: 8 });
    expect((await getDoc(publicDoc)).data()).toEqual({
      pricing: { filamentPricePerKg: 25, filamentPricesByMaterial: { petg: 40 } },
      stockColors: { pla: ['#ea580c'], petg: ['#1a1a1a'] },
    });
    await assertFails(getDoc(doc(anon(), 'spools', 's1')));
    await assertFails(getDoc(doc(anon(), 'config', 'stock')));
    await assertFails(updateDoc(doc(ada(), 'config', 'public'), { stockColors: {} }));

    expect((await getDoc(doc(admin(), 'spools', 's1'))).data().remainingGrams).toBe(81);
    expect((await getDoc(doc(admin(), 'spools', 's2'))).exists()).toBe(false);
    await storage.updateSpool('s1', { remainingGrams: 1 });
    expect((await getDoc(publicDoc)).data().stockColors.pla).toEqual(['#ea580c']);
    await storage.updateSpool('s1', { remainingGrams: 0 });
    expect((await getDoc(publicDoc)).data().stockColors).toEqual({ petg: ['#1a1a1a'] });
    await storage.setConfig({ pricing: { filamentPricePerKg: 25, filamentPricesByMaterial: {} } });
    expect((await getDoc(publicDoc)).data()).toEqual({
      pricing: { filamentPricePerKg: 25, filamentPricesByMaterial: {} },
      stockColors: { petg: ['#1a1a1a'] },
    });
  });

  it('réservées au propriétaire', async () => {
    await seed((db) => setDoc(doc(db, 'spools', 's1'), { id: 's1', name: 'PLA' }));
    await assertFails(getDoc(doc(anon(), 'spools', 's1')));
    await assertFails(getDoc(doc(ada(), 'spools', 's1')));
    await assertFails(setDoc(doc(ada(), 'spools', 's2'), { id: 's2' }));
    await assertSucceeds(getDoc(doc(admin(), 'spools', 's1')));
    await assertSucceeds(setDoc(doc(admin(), 'spools', 's2'), { id: 's2' }));
  });
});

describe('abonnements push privés', () => {
  it('permet l’inscription par le demandeur et la lecture par le propriétaire du site', async () => {
    const device = (db, uid = 'uid_ada') => doc(db, 'pushSubscriptions', uid, 'devices', 'a'.repeat(64));
    const subscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/subscription',
      p256dh: 'b'.repeat(87),
      auth: 'c'.repeat(22),
    };
    await assertFails(setDoc(device(ada(), 'uid_bob'), subscription));
    await assertFails(setDoc(device(ada()), { ...subscription, extra: true }));
    await assertSucceeds(setDoc(device(ada()), subscription));
    await assertFails(getDoc(device(anon())));
    await assertFails(getDoc(device(bob())));
    await assertFails(getDoc(device(fakeAdmin())));
    await assertFails(updateDoc(device(bob()), { endpoint: 'https://example.org/device' }));
    await assertSucceeds(getDoc(device(ada())));
    await assertSucceeds(getDocs(collection(admin(), 'pushSubscriptions', 'uid_ada', 'devices')));
    await assertSucceeds(deleteDoc(device(admin())));
  });
});

describe('clôture d’une demande', () => {
  it('permet de terminer sans stock puis de clore à la remise', async () => {
    const request = newRequest({ status: 'printing', printStartedAt: Date.now() });
    await seedRequest(request);
    stockContext.db = admin();
    const completedAt = Date.now();
    await storage.updateRequest(request.id, { status: 'completed', completedAt }, request);
    await assertFails(changeRequest(ada(), request.id, { status: 'picked_up' }));
    await storage.updateRequest(request.id, { status: 'picked_up' }, { ...request, status: 'completed' });
    expect((await getDoc(doc(admin(), 'requests', request.id))).data()).toMatchObject({ status: 'picked_up', completedAt });
    expect((await getDoc(doc(anon(), 'publicQueue', request.id))).data().status).toBe('picked_up');
  });
});

describe('photo privée de la pièce terminée', () => {
  const photoDoc = (db, id = 'r1') => doc(db, 'requests', id, 'photos', 'completion');
  const image = 'data:image/jpeg;base64,' + 'A'.repeat(650_000);

  it.each(['completed', 'picked_up'])('permet de joindre une photo après coup au statut %s', async status => {
    const request = newRequest({ status, completedAt: 12, filamentUsed: [{ spoolId: 'old', grams: 15 }] });
    const owner = admin();
    await assertSucceeds(writeRequest(owner, request));
    const previousQueue = (await getDoc(doc(anon(), 'publicQueue', request.id))).data();
    const jpeg = 'data:image/jpeg;base64,AAAA';
    stockContext.db = ada();
    await assertFails(storage.setCompletionPhoto(request, jpeg));
    stockContext.db = owner;
    await assertSucceeds(storage.setCompletionPhoto(request, jpeg));
    await expect(storage.setCompletionPhoto(request, jpeg)).rejects.toThrow('a changé');
    const updated = (await getDoc(doc(owner, 'requests', request.id))).data();
    expect(updated).toMatchObject({ status, completedAt: 12, filamentUsed: request.filamentUsed, hasCompletionPhoto: true });
    expect(updated.completionPhotoVersion).toEqual(expect.any(String));
    expect((await assertSucceeds(getDoc(photoDoc(ada())))).data()).toEqual({
      image: jpeg, version: updated.completionPhotoVersion,
    });
    await assertFails(getDoc(photoDoc(bob())));
    await assertFails(getDoc(photoDoc(anon())));
    expect((await getDoc(doc(anon(), 'publicQueue', request.id))).data()).toEqual(previousQueue);
  });

  it('conserve le retour et exige un nouvel accord pour remplacer une photo approuvée', async () => {
    const request = newRequest({ status: 'picked_up', hasCompletionPhoto: true });
    const first = 'data:image/jpeg;base64,AAAA';
    const second = 'data:image/jpeg;base64,BBBB';
    const owner = admin();
    await assertSucceeds(writeRequest(owner, request));
    await assertSucceeds(setDoc(photoDoc(owner), { image: first }));
    stockContext.db = ada();
    await assertSucceeds(storage.saveFeedback(request.id, 4, 'Merci', false, true));

    stockContext.db = owner;
    const galleryText = { title: 'Engrenage', description: '' };
    const originalGalleryId = await storage.addGalleryItem(galleryText, { thumb: first, image: first }, { id: request.id, version: null });
    await assertSucceeds(storage.setCompletionPhoto(request, second));
    const updated = (await getDoc(doc(owner, 'requests', request.id))).data();
    expect((await getDoc(photoDoc(ada()))).data().image).toBe(second);
    expect((await storage.loadFeedback(request.id))).toMatchObject({ rating: 4, comment: 'Merci' });
    expect(await storage.loadGalleryPhoto(originalGalleryId)).toBe(first);
    await expect(storage.addGalleryItem(galleryText, { thumb: second, image: second }, {
      id: request.id, version: updated.completionPhotoVersion,
    })).rejects.toThrow('donner son accord');

    stockContext.db = ada();
    await assertFails(storage.saveFeedback(request.id, 4, 'Merci', false, true));
    await assertSucceeds(storage.saveFeedback(request.id, 4, 'Merci', false, true, updated.completionPhotoVersion));
    stockContext.db = owner;
    await assertSucceeds(storage.addGalleryItem(galleryText, { thumb: second, image: second }, {
      id: request.id, version: updated.completionPhotoVersion,
    }));
  });

  it('publie la photo dans la même opération que la fin, sans exposer de référence dans la file', async () => {
    const request = newRequest({ status: 'printing', printStartedAt: Date.now() });
    await seedRequest(request);
    const owner = admin();
    const requester = ada();
    stockContext.db = owner;

    await assertFails(setDoc(photoDoc(owner), { image }));
    await expect(storage.setCompletionPhoto(request, image)).rejects.toThrow('prête ou récupérée');
    await assertFails(setDoc(photoDoc(requester), { image }));
    await assertFails(changeRequest(requester, request.id, { hasCompletionPhoto: true }));
    await storage.recordPrintOutcome(request, null, false, image);

    const ready = (await getDoc(doc(owner, 'requests', request.id))).data();
    expect(ready).toMatchObject({ status: 'completed', hasCompletionPhoto: true });
    expect(ready).not.toHaveProperty('image');
    expect((await assertSucceeds(getDoc(photoDoc(requester)))).data().image).toBe(image);
    await assertFails(getDoc(photoDoc(anon())));
    await assertFails(getDoc(photoDoc(bob())));
    await assertFails(updateDoc(photoDoc(requester), { image }));
    const publicEntry = (await getDoc(doc(anon(), 'publicQueue', request.id))).data();
    expect(publicEntry).not.toHaveProperty('hasCompletionPhoto');
    expect(publicEntry).not.toHaveProperty('image');

    await storage.updateRequest(request.id, { status: 'picked_up' }, ready);
    await assertSucceeds(getDoc(photoDoc(requester)));
    await storage.updateRequest(request.id, { status: 'accepted', completedAt: null });
    expect((await getDoc(photoDoc(owner))).exists()).toBe(false);
    await assertFails(getDoc(photoDoc(requester)));
  });

  it('décompte le filament avec la photo et la supprime lors de la suppression de la demande', async () => {
    const request = newRequest({ status: 'printing', printStartedAt: Date.now() });
    await seedRequest(request);
    const owner = admin();
    stockContext.db = owner;
    await storage.addSpool({ id: 's1', name: 'PLA noir', material: 'pla', colorHex: '#1a1a1a', totalGrams: 1000, remainingGrams: 1000 });

    await storage.recordPrintOutcome(request, [{ spoolId: 's1', grams: 15 }], false, 'data:image/jpeg;base64,AAAA');
    expect((await getDoc(doc(owner, 'spools', 's1'))).data().remainingGrams).toBe(985);
    await assertSucceeds(getDoc(photoDoc(ada())));
    await storage.deleteRequest(request.id);
    expect((await getDoc(photoDoc(owner))).exists()).toBe(false);
  });

  it('rejette une photo invalide sans marquer la pièce prête', async () => {
    const request = newRequest({ status: 'printing' });
    await seedRequest(request);
    const owner = admin();
    stockContext.db = owner;
    await assertFails(storage.recordPrintOutcome(request, null, false, 'https://example.net/photo.jpg'));
    expect((await getDoc(doc(owner, 'requests', request.id))).data().status).toBe('printing');
    expect((await getDoc(photoDoc(owner))).exists()).toBe(false);
  });
});

describe('config', () => {
  it('publie la reprise et bloque un lancement pendant la pause, même depuis un onglet non synchronisé', async () => {
    const queuePausedUntil = Date.now() + 3_600_000;
    await seedRequest({ status: 'accepted' });
    const owner = admin();
    stockContext.db = owner;
    await storage.setConfig({ queuePausedUntil });

    expect((await getDoc(doc(anon(), 'config', 'public'))).data()).toEqual({ queuePausedUntil });
    await assertFails(updateDoc(doc(ada(), 'config', 'public'), { queuePausedUntil: null }));
    await expect(storage.updateRequest('r1', { status: 'printing' })).rejects.toMatchObject({ code: 'queue-paused' });
    expect((await getDoc(doc(owner, 'requests', 'r1'))).data().status).toBe('accepted');

    await storage.setConfig({ queuePausedUntil: null });
    await storage.updateRequest('r1', { status: 'printing' });
    expect((await getDoc(doc(anon(), 'publicQueue', 'r1'))).data().status).toBe('printing');
  });

  it('ne restitue le filament d’une demande rouverte que si son lancement est autorisé', async () => {
    const request = newRequest({ status: 'completed', filamentUsed: [{ spoolId: 's1', grams: 7 }] });
    await seedRequest(request);
    const owner = admin();
    stockContext.db = owner;
    await storage.addSpool({ id: 's1', name: 'PLA noir', remainingGrams: 0, colorHex: '#1a1a1a', material: 'pla' });
    const spool = doc(owner, 'spools', 's1');
    const patch = { status: 'printing', filamentUsed: [] };
    await storage.setConfig({ queuePausedUntil: Date.now() + 3_600_000 });

    await expect(storage.updateRequest(request.id, patch, request)).rejects.toMatchObject({ code: 'queue-paused' });
    expect((await getDoc(spool)).data().remainingGrams).toBe(0);

    await storage.setConfig({ queuePausedUntil: null });
    await storage.updateRequest(request.id, patch, request);
    expect((await getDoc(spool)).data().remainingGrams).toBe(7);
    expect((await getDoc(doc(owner, 'requests', request.id))).data()).toMatchObject(patch);
  });

  it('config/public : lecture publique, écriture propriétaire', async () => {
    await seed((db) => setDoc(doc(db, 'config', 'public'), { pricing: { margin: 0.1 } }));
    await assertSucceeds(getDoc(doc(anon(), 'config', 'public')));
    await assertFails(setDoc(doc(ada(), 'config', 'public'), { pricing: { margin: 0 } }));
    await assertFails(setDoc(doc(anon(), 'config', 'public'), { pricing: { margin: 0 } }));
    await assertSucceeds(setDoc(doc(admin(), 'config', 'public'), { pricing: { margin: 0.2 } }));
  });

  it('ferme l’ancienne config du webhook et réserve le dernier passage à l’admin', async () => {
    await seed(db => setDoc(doc(db, 'config', 'private'), { webhookUrl: 'https://example.test/legacy' }));
    for (const db of [anon(), ada(), admin()]) {
      await assertFails(getDoc(doc(db, 'config', 'private')));
      await assertFails(setDoc(doc(db, 'config', 'private'), { webhookUrl: '' }));
    }
    await assertFails(setDoc(doc(ada(), 'config', 'adminActivity'), { lastAdminSeen: 21 }));
    await assertFails(getDoc(doc(anon(), 'config', 'adminActivity')));
    await assertSucceeds(setDoc(doc(admin(), 'config', 'adminActivity'), { lastAdminSeen: 21 }));
    await assertSucceeds(getDoc(doc(admin(), 'config', 'adminActivity')));
  });

  it('config/migration et autres documents : propriétaire uniquement', async () => {
    await assertFails(setDoc(doc(ada(), 'config', 'migration'), { migratedAt: 1 }));
    await assertFails(getDoc(doc(ada(), 'config', 'migration')));
    await assertSucceeds(setDoc(doc(admin(), 'config', 'migration'), { migratedAt: 1 }));
  });
});

describe('réorganisation de la file', () => {
  it('réserve le marquage urgent au propriétaire et le conserve lors d’un déplacement manuel', async () => {
    const now = Date.now();
    const owner = admin();
    const queue = [
      newRequest({ id: 'a', status: 'accepted', order: 10, estimate: { hours: 2 } }),
      newRequest({ id: 'b', status: 'accepted', order: 20, estimate: { hours: 1 } }),
    ];
    await Promise.all(queue.map(request => writeRequest(owner, request)));
    const readPublic = async () => (await getDocs(query(collection(anon(), 'publicQueue'), orderBy('order'))))
      .docs.map(entry => ({ id: entry.id, ...entry.data() }));
    const entry = doc(anon(), 'publicQueue', 'b');

    await assertFails(changeRequest(ada(), 'b', { urgent: true }));
    await assertFails(updateDoc(doc(ada(), 'publicQueue', 'b'), { urgent: true }));
    stockContext.db = owner;
    await storage.updateRequest('b', { urgent: true }, queue[1]);
    expect((await getDoc(entry)).data()).toEqual({
      status: 'accepted', order: 20, durationHours: 1, printStartedAt: null, urgent: true,
    });
    expect(computeSchedule(await readPublic(), now).b.startAt).toBe(now + 2 * 3_600_000);

    await storage.reorderQueue(planQueueMove(queue, 'b', 'a', 'before'));
    const reordered = await readPublic();
    expect(reordered.map(request => request.id)).toEqual(['b', 'a']);
    expect(reordered[0].urgent).toBe(true);
    expect(computeSchedule(reordered, now).b.startAt).toBe(now);

    await storage.updateRequest('b', { urgent: false });
    expect((await getDoc(entry)).data()).not.toHaveProperty('urgent');
    expect((await readPublic()).map(request => request.id)).toEqual(['b', 'a']);
  });

  it('affiche l’urgence pendant l’impression et la retire de la projection publique à la fin', async () => {
    const owner = admin();
    stockContext.db = owner;
    const request = newRequest({ status: 'accepted', urgent: true });
    await writeRequest(owner, request);
    const entry = doc(anon(), 'publicQueue', request.id);

    await storage.updateRequest(request.id, { status: 'printing' });
    expect((await getDoc(entry)).data()).toMatchObject({ status: 'printing', urgent: true });
    await storage.updateRequest(request.id, { status: 'completed' });
    expect((await getDoc(entry)).data()).not.toHaveProperty('urgent');
  });

  it('publie atomiquement le nouvel ordre et recalcule les délais après la pause', async () => {
    const now = Date.now();
    const resumes = now + 3_600_000;
    const owner = admin();
    const queue = [
      newRequest({ id: 'a', status: 'accepted', order: 10, estimate: { hours: 2 } }),
      newRequest({ id: 'run', status: 'printing', order: 20, estimate: { hours: 1 }, printStartedAt: now }),
      newRequest({ id: 'b', status: 'accepted', order: 30, estimate: { hours: 3 } }),
      newRequest({ id: 'c', status: 'accepted', order: 40, estimate: { hours: 1 } }),
    ];
    await Promise.all(queue.map(request => writeRequest(owner, request)));
    const readPublic = async () => (await getDocs(query(collection(anon(), 'publicQueue'), orderBy('order'))))
      .docs.map(entry => ({ id: entry.id, ...entry.data() }));
    expect(computeSchedule(await readPublic(), now, resumes).c.startAt).toBe(resumes + 5 * 3_600_000);

    const move = planQueueMove(queue, 'c', 'a', 'before');
    stockContext.db = ada();
    await assertFails(storage.reorderQueue(move));
    stockContext.db = owner;
    await storage.reorderQueue(move);

    const publicQueue = await readPublic();
    expect(publicQueue.map(entry => entry.id)).toEqual(['c', 'a', 'run', 'b']);
    expect((await getDoc(doc(owner, 'requests', 'c'))).data()).toMatchObject({ order: publicQueue[0].order, ownerUid: 'uid_ada' });
    expect(publicQueue[0]).not.toHaveProperty('ownerUid');
    const schedule = computeSchedule(publicQueue, now, resumes);
    expect(schedule.run.endAt).toBe(resumes);
    expect(schedule.c.startAt).toBe(resumes);
    expect(schedule.a.startAt).toBe(resumes + 3_600_000);
    expect(schedule.b.startAt).toBe(resumes + 3 * 3_600_000);
  });

  it('refuse un dépôt obsolète si une des impressions a été lancée', async () => {
    const owner = admin();
    const queue = [
      newRequest({ id: 'a', status: 'accepted', order: 10 }),
      newRequest({ id: 'b', status: 'accepted', order: 20 }),
    ];
    await Promise.all(queue.map(request => writeRequest(owner, request)));
    const move = planQueueMove(queue, 'b', 'a', 'before');
    stockContext.db = owner;
    await storage.updateRequest('a', { status: 'printing' });
    await expect(storage.reorderQueue(move)).rejects.toMatchObject({ code: 'queue-changed' });
    const unchanged = (await getDoc(doc(anon(), 'publicQueue', 'b'))).data();
    expect(unchanged).toMatchObject({ status: 'accepted', order: 20 });
  });
});

describe('files (pièces jointes)', () => {
  const file = (ownerUid = 'uid_ada') => ({ ownerUid, name: 'a.stl', size: 12, chunkCount: 1 });

  it('un fragment historique sans métadonnées reste réservé au propriétaire', async () => {
    const fragment = (db) => doc(db, 'files', 'historique', 'chunks', '0');
    await seed((db) => setDoc(fragment(db), { i: 0, data: 'abc' }));
    await assertFails(setDoc(doc(ada(), 'files', 'historique'), file()));
    await assertFails(getDoc(fragment(ada())));
    await assertFails(getDoc(fragment(anon())));
    await assertSucceeds(getDoc(fragment(admin())));
  });

  it('lecture des métadonnées et fragments réservée à l’auteur et au propriétaire', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'privateFiles', 'f1'), file());
      await setDoc(doc(db, 'privateFiles', 'f1', 'chunks', '0'), { i: 0, data: 'abc' });
    });
    for (const db of [anon(), bob()]) {
      await assertFails(getDoc(doc(db, 'privateFiles', 'f1')));
      await assertFails(getDoc(doc(db, 'privateFiles', 'f1', 'chunks', '0')));
      await assertFails(getDocs(collection(db, 'privateFiles', 'f1', 'chunks')));
    }
    for (const db of [ada(), admin()]) {
      await assertSucceeds(getDoc(doc(db, 'privateFiles', 'f1')));
      await assertSucceeds(getDocs(collection(db, 'privateFiles', 'f1', 'chunks')));
    }
    await assertFails(getDocs(collection(ada(), 'privateFiles')));
  });

  it('un utilisateur connecté peut envoyer un fichier, pas un visiteur', async () => {
    await assertFails(setDoc(doc(ada(), 'privateFiles', 'f1', 'chunks', '0'), { i: 0, data: 'abc' }));
    await assertFails(setDoc(doc(ada(), 'privateFiles', 'f1'), file('uid_bob')));
    await assertSucceeds(setDoc(doc(ada(), 'privateFiles', 'f1'), file()));
    await assertSucceeds(setDoc(doc(ada(), 'privateFiles', 'f1', 'chunks', '0'), { i: 0, data: 'abc' }));
    await assertFails(setDoc(doc(bob(), 'privateFiles', 'f1', 'chunks', '1'), { i: 1, data: 'abc' }));
    await assertFails(setDoc(doc(anon(), 'privateFiles', 'f2'), { name: 'b.stl' }));
    await assertFails(setDoc(doc(anon(), 'privateFiles', 'f2', 'chunks', '0'), { i: 0, data: 'x' }));
  });

  it('refuse les nouveaux descripteurs historiques et les liens hors HTTP(S)', async () => {
    const owner = ada();
    const legacy = { name: 'a.stl', size: 1, url: 'https://example.test/a.stl' };
    await assertFails(writeRequest(owner, newRequest({ file: legacy })));
    await assertFails(writeRequest(owner, newRequest({ link: 'file:///a.stl' })));
    await assertFails(writeRequest(owner, newRequest({ link: 'https://user@example.test/a.stl' })));
    await assertSucceeds(writeRequest(owner, newRequest({ link: 'https://example.test/a.stl' })));

    const patch = { editVersion: 1, status: 'pending', estimate: null, volumeCm3: null, quotedAt: null };
    await assertFails(changeRequest(owner, 'r1', { ...patch, file: legacy }));
    await assertFails(changeRequest(owner, 'r1', { ...patch, link: 'file:///b.stl' }));
    await assertSucceeds(changeRequest(owner, 'r1', { ...patch, link: 'https://example.test/b.stl' }));
  });

  it('une demande ne peut pas référencer la pièce jointe d’un autre compte', async () => {
    await assertSucceeds(setDoc(doc(bob(), 'privateFiles', 'f-bob'), file('uid_bob')));
    const request = newRequest({ file: { fileId: 'f-bob', private: true, name: 'a.stl', size: 3 } });
    await assertFails(writeRequest(ada(), request));
    await assertSucceeds(writeRequest(bob(), { ...request, ownerUid: 'uid_bob', ownerEmail: 'bob@example.com' }));
  });

  it('personne ne peut écraser ni supprimer un fichier existant (sauf le propriétaire)', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'privateFiles', 'f1'), { name: 'a.stl', chunkCount: 1 });
      await setDoc(doc(db, 'privateFiles', 'f1', 'chunks', '0'), { i: 0, data: 'abc' });
    });
    await assertFails(setDoc(doc(bob(), 'privateFiles', 'f1'), { name: 'piraté.stl', chunkCount: 1 }));
    await assertFails(setDoc(doc(bob(), 'privateFiles', 'f1', 'chunks', '0'), { i: 0, data: 'XXX' }));
    await assertFails(deleteDoc(doc(bob(), 'privateFiles', 'f1')));
    await assertFails(deleteDoc(doc(bob(), 'privateFiles', 'f1', 'chunks', '0')));
    await assertSucceeds(deleteDoc(doc(admin(), 'privateFiles', 'f1', 'chunks', '0')));
    await assertSucceeds(deleteDoc(doc(admin(), 'privateFiles', 'f1')));
  });
});

describe('bornes des écritures du demandeur', () => {
  const submit = (over) => {
    const request = newRequest(over);
    const db = ada();
    const batch = writeBatch(db);
    batch.set(doc(db, 'requests', request.id), request);
    batch.set(doc(db, 'publicQueue', request.id), publicQueueFields(request));
    return batch.commit();
  };

  it('un demandeur ne choisit pas sa place dans la file', async () => {
    const now = Date.now();
    await assertFails(submit({ order: 0 }));
    await assertFails(submit({ createdAt: 0, order: 0 }));
    await assertFails(submit({ createdAt: now - 2 * 3_600_000, order: now - 2 * 3_600_000 }));
    await assertFails(submit({ createdAt: now + 2 * 3_600_000, order: now + 2 * 3_600_000 }));
    await assertSucceeds(submit({ createdAt: now - 5 * 60_000, order: now - 5 * 60_000 }));
  });

  it('refuse un matériau, des couleurs ou un volume mal formés', async () => {
    await assertFails(submit({ material: 'x'.repeat(21) }));
    await assertFails(submit({ colorType: 'autre' }));
    await assertFails(submit({ color: { name: 'Noir', hex: 'url(https://example.org)' } }));
    await assertFails(submit({ colorType: 'multi', color: null, colors: [null] }));
    await assertFails(submit({ volumeCm3: 'beaucoup' }));
    await assertSucceeds(submit({
      colorType: 'multi', color: null, volumeCm3: 12.5,
      colors: [{ name: 'Noir', hex: '#1a1a1a' }, { name: 'Au choix', hex: null }],
    }));
  });

  it('un devis de plus de 30 jours ne peut plus être accepté', async () => {
    const DAY = 86_400_000;
    const quote = { source: 'quote', total: 5 };
    const accept = id => {
      stockContext.db = ada();
      return storage.updateRequest(id, { status: 'accepted' });
    };
    await seedRequest({ id: 'perime', status: 'quoted', quote, quotedAt: Date.now() - 31 * DAY });
    await seedRequest({ id: 'valable', status: 'quoted', quote, quotedAt: Date.now() - 29 * DAY });
    await assertFails(accept('perime'));
    await assertSucceeds(accept('valable'));
    // Refuser reste possible.
    stockContext.db = ada();
    await assertSucceeds(storage.updateRequest('perime', { status: 'cancelled' }));
  });

  it('un fichier est limité à ses morceaux déclarés', async () => {
    const meta = { ownerUid: 'uid_ada', name: 'a.stl', size: 12, mime: '', chunkCount: 2 };
    const chunk = (id, data) => setDoc(doc(ada(), 'privateFiles', 'f1', 'chunks', id), data);
    await assertFails(setDoc(doc(ada(), 'privateFiles', 'f1'), { ...meta, size: 11 * 1024 * 1024 }));
    await assertFails(setDoc(doc(ada(), 'privateFiles', 'f1'), { ...meta, name: 'x'.repeat(256) }));
    await assertSucceeds(setDoc(doc(ada(), 'privateFiles', 'f1'), meta));
    await assertSucceeds(chunk('1', { i: 1, data: 'x'.repeat(900_000) }));
    await assertFails(chunk('2', { i: 2, data: 'abc' }));
    await assertFails(chunk('0', { i: 1, data: 'abc' }));
    await assertFails(chunk('autre', { i: 0, data: 'abc' }));
    await assertFails(chunk('0', { i: 0, data: 'x'.repeat(900_001) }));
    await assertFails(chunk('0', { i: 0, data: 'abc', extra: 1 }));
  });

  it('le propriétaire supprime un fichier inutilisé, jamais un fichier joint', async () => {
    const file = { fileId: 'joint', private: true, name: 'a.stl', size: 12 };
    await seedRequest({ file });
    await seed(async (db) => {
      for (const id of ['joint', 'perdu']) {
        await setDoc(doc(db, 'privateFiles', id), { ownerUid: 'uid_ada', name: 'a.stl', size: 12, chunkCount: 1 });
        await setDoc(doc(db, 'privateFiles', id, 'chunks', '0'), { i: 0, data: 'abc' });
      }
    });
    stockContext.db = admin();
    expect(await storage.deleteOrphanFile('joint')).toBe(false);
    expect(await storage.deleteOrphanFile('perdu')).toBe(true);
    expect((await getDoc(doc(admin(), 'privateFiles', 'joint'))).exists()).toBe(true);
    expect((await getDoc(doc(admin(), 'privateFiles', 'perdu'))).exists()).toBe(false);
    expect((await getDocs(collection(admin(), 'privateFiles', 'perdu', 'chunks'))).empty).toBe(true);
  });
});

describe('users (profils)', () => {
  const profile = (uid, over = {}) => ({
    uid, displayName: 'Ada', email: 'ada@example.com', photoURL: null, lastSeenAt: 1, ...over,
  });

  it('chacun lit et écrit son propre profil', async () => {
    await assertSucceeds(setDoc(doc(ada(), 'users', 'uid_ada'), profile('uid_ada')));
    await assertSucceeds(getDoc(doc(ada(), 'users', 'uid_ada')));
    await assertSucceeds(setDoc(doc(ada(), 'users', 'uid_ada'), { lastSeenAt: 2 }, { merge: true }));
  });

  it('on ne lit ni n\'écrit le profil d\'un autre', async () => {
    await seed((db) => setDoc(doc(db, 'users', 'uid_bob'), profile('uid_bob')));
    await assertFails(getDoc(doc(ada(), 'users', 'uid_bob')));
    await assertFails(setDoc(doc(ada(), 'users', 'uid_bob'), profile('uid_bob')));
  });

  it('la liste des membres est réservée au propriétaire', async () => {
    await seed((db) => setDoc(doc(db, 'users', 'uid_bob'), profile('uid_bob')));
    await assertFails(getDocs(collection(ada(), 'users')));
    await assertFails(getDocs(collection(anon(), 'users')));
    await assertSucceeds(getDocs(collection(admin(), 'users')));
    await assertSucceeds(getDoc(doc(admin(), 'users', 'uid_bob')));
  });

  it('refuse les champs inattendus et un uid qui ne correspond pas', async () => {
    await assertFails(setDoc(doc(ada(), 'users', 'uid_ada'), profile('uid_ada', { isAdmin: true })));
    await assertFails(setDoc(doc(ada(), 'users', 'uid_ada'), profile('uid_bob')));
  });

  it('refuse l’e-mail d’un autre et un nom démesuré', async () => {
    await assertFails(setDoc(doc(ada(), 'users', 'uid_ada'), profile('uid_ada', { email: 'bob@example.com' })));
    await assertFails(setDoc(doc(ada(), 'users', 'uid_ada'), profile('uid_ada', { displayName: 'x'.repeat(201) })));
  });

  it('un visiteur non connecté ne peut rien', async () => {
    await assertFails(setDoc(doc(anon(), 'users', 'x'), profile('x')));
  });
});

describe('queue/main (ancien format)', () => {
  it('lecture propriétaire seulement, aucune écriture', async () => {
    await seed((db) => setDoc(doc(db, 'queue', 'main'), { requests: [], adminPin: '1234' }));
    await assertFails(getDoc(doc(anon(), 'queue', 'main')));
    await assertFails(getDoc(doc(ada(), 'queue', 'main')));
    await assertSucceeds(getDoc(doc(admin(), 'queue', 'main')));
    await assertFails(setDoc(doc(admin(), 'queue', 'main'), { requests: [] }));
    await assertFails(setDoc(doc(ada(), 'queue', 'main'), { requests: [] }));
  });
});

describe('propriétaire : l\'email doit être vérifié', () => {
  it('un compte avec l\'email propriétaire mais non vérifié n\'a aucun droit', async () => {
    await seed((db) => setDoc(doc(db, 'spools', 's1'), { id: 's1' }));
    await assertFails(getDoc(doc(fakeAdmin(), 'spools', 's1')));
    await assertFails(setDoc(doc(fakeAdmin(), 'config', 'public'), { pricing: null }));
  });

  it('un email proche (casse, sous-domaine) ne passe pas', async () => {
    await seed((db) => setDoc(doc(db, 'spools', 's1'), { id: 's1' }));
    for (const email of ['Colin42660@gmail.com', 'colin42660@gmail.com.evil.io', 'xcolin42660@gmail.com']) {
      await assertFails(getDoc(doc(user('uid_x', email), 'spools', 's1')));
    }
  });
});

describe('tout le reste est refusé', () => {
  it('collection inconnue, même pour le propriétaire', async () => {
    await assertFails(setDoc(doc(admin(), 'divers', 'x'), { a: 1 }));
    await assertFails(getDoc(doc(admin(), 'divers', 'x')));
    await assertFails(setDoc(doc(ada(), 'divers', 'x'), { a: 1 }));
  });
});
