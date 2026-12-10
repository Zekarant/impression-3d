// Teste firestore.rules contre l'émulateur Firestore.
// Lancer avec : npm run test:rules   (Java requis, voir README)

import { readFileSync } from 'node:fs';
import { describe, it, beforeAll, afterAll, beforeEach, expect, vi } from 'vitest';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, setLogLevel, where, query, writeBatch,
} from 'firebase/firestore';
import { storage } from '../../src/lib/storage';
import { publicQueueFields } from '../../src/lib/schedule';

const stockContext = vi.hoisted(() => ({ db: null }));
vi.mock('../../src/firebase/config', () => ({
  get db() { return stockContext.db; },
  isFirebaseEnabled: true,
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
const user = (uid, email = `${uid}@example.com`) =>
  env.authenticatedContext(uid, { email, email_verified: true }).firestore();
const ada = () => user('uid_ada', 'ada@example.com');
const bob = () => user('uid_bob', 'bob@example.com');
const admin = () => user('uid_admin', ADMIN_EMAIL);
const fakeAdmin = () =>
  env.authenticatedContext('uid_fake', { email: ADMIN_EMAIL, email_verified: false }).firestore();

const seed = (fn) => env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));

// ----- Données -----
const newRequest = (over = {}) => ({
  id: 'r1', createdAt: Date.now(), order: Date.now(), status: 'pending', ownerNotes: '',
  firstName: 'Ada', lastName: 'Lovelace', partName: 'Engrenage', description: 'Pour une horloge',
  quantity: 1, material: 'pla', colorType: 'mono', color: { name: 'Noir', hex: '#1a1a1a' },
  colors: [], link: '', file: null, estimate: null, volumeCm3: null,
  ownerUid: 'uid_ada', ownerEmail: 'ada@example.com',
  ...over,
});
const seedRequest = (over = {}) =>
  seed((db) => setDoc(doc(db, 'requests', over.id || 'r1'), newRequest(over)));

function writeRequest(db, request, id = request.id) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'requests', id), request);
  batch.set(doc(db, 'publicQueue', id), publicQueueFields(request));
  return batch.commit();
}

async function changeRequest(db, id, patch) {
  const current = (await getDoc(doc(admin(), 'requests', id))).data();
  const batch = writeBatch(db);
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

    it('le propriétaire envoie le devis (pending → quoted)', async () => {
      await seedRequest();
      await assertSucceeds(updateDoc(ref(admin()), { status: 'quoted', estimate: quote }));
    });

    it('l\'auteur ne peut pas s\'auto-envoyer un devis', async () => {
      await seedRequest();
      await assertFails(updateDoc(ref(ada()), { status: 'quoted', estimate: quote }));
    });
  });

  it('le propriétaire modifie et supprime', async () => {
    await seedRequest();
    await assertSucceeds(updateDoc(doc(admin(), 'requests', 'r1'), { status: 'accepted', ownerNotes: 'ok' }));
    await assertSucceeds(deleteDoc(doc(admin(), 'requests', 'r1')));
  });

  it('le propriétaire peut aussi créer (ex. migration)', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'requests', 'r9'), newRequest({ id: 'r9', status: 'accepted', ownerUid: 'autre' })));
  });
});

describe('publicQueue', () => {
  it('publie uniquement le statut et les paramètres du délai public', async () => {
    stockContext.db = ada();
    const request = newRequest({ order: 20, estimate: { hours: 2, total: 15 } });
    await assertFails(setDoc(doc(ada(), 'requests', request.id), request));
    await storage.addRequest(request);
    const entry = doc(anon(), 'publicQueue', request.id);
    expect((await assertSucceeds(getDoc(entry))).data()).toEqual({
      status: 'pending', order: 20, durationHours: null, printStartedAt: null,
    });
    await assertSucceeds(getDocs(collection(anon(), 'publicQueue')));
    await assertFails(updateDoc(doc(ada(), 'publicQueue', request.id), { status: 'printing' }));
    await assertFails(updateDoc(doc(bob(), 'publicQueue', request.id), { order: 20 }));
    await assertFails(updateDoc(doc(ada(), 'publicQueue', request.id), { ownerEmail: 'ada@example.com' }));
    await assertFails(updateDoc(doc(admin(), 'publicQueue', request.id), { file: { name: 'modèle.stl' } }));

    stockContext.db = admin();
    await storage.updateRequest(request.id, { status: 'quoted' });
    stockContext.db = ada();
    await storage.updateRequest(request.id, { status: 'accepted' });
    expect((await getDoc(entry)).data()).toEqual({
      status: 'accepted', order: 20, durationHours: 2, printStartedAt: null,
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

    await storage.updateSpool('s1', { remainingGrams: 0 });
    expect((await getDoc(publicDoc)).data().stockColors.pla).toEqual(['#ea580c']);
    await storage.deleteSpool('s2');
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

describe('config', () => {
  it('config/public : lecture publique, écriture propriétaire', async () => {
    await seed((db) => setDoc(doc(db, 'config', 'public'), { pricing: { margin: 0.1 } }));
    await assertSucceeds(getDoc(doc(anon(), 'config', 'public')));
    await assertFails(setDoc(doc(ada(), 'config', 'public'), { pricing: { margin: 0 } }));
    await assertFails(setDoc(doc(anon(), 'config', 'public'), { pricing: { margin: 0 } }));
    await assertSucceeds(setDoc(doc(admin(), 'config', 'public'), { pricing: { margin: 0.2 } }));
  });

  it('config/private (webhook) : propriétaire uniquement', async () => {
    await seed((db) => setDoc(doc(db, 'config', 'private'), { webhookUrl: 'https://discord.com/api/webhooks/1/secret' }));
    await assertFails(getDoc(doc(anon(), 'config', 'private')));
    await assertFails(getDoc(doc(ada(), 'config', 'private')));
    await assertFails(setDoc(doc(ada(), 'config', 'private'), { webhookUrl: 'https://evil.example' }));
    await assertSucceeds(getDoc(doc(admin(), 'config', 'private')));
    await assertSucceeds(setDoc(doc(admin(), 'config', 'private'), { webhookUrl: 'x' }, { merge: true }));
  });

  it('config/migration et autres documents : propriétaire uniquement', async () => {
    await assertFails(setDoc(doc(ada(), 'config', 'migration'), { migratedAt: 1 }));
    await assertFails(getDoc(doc(ada(), 'config', 'migration')));
    await assertSucceeds(setDoc(doc(admin(), 'config', 'migration'), { migratedAt: 1 }));
  });
});

describe('files (pièces jointes)', () => {
  const file = (ownerUid = 'uid_ada') => ({ ownerUid, name: 'a.stl', chunkCount: 1 });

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
