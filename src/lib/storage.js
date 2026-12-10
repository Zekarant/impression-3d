// Abstraction de persistance.
//
// Deux backends interchangeables, même API :
//   1. Firestore — sync temps réel multi-utilisateurs (si Firebase configuré).
//      Données découpées en collections pour pouvoir appliquer des règles de
//      sécurité par rôle (voir firestore.rules) :
//        requests/{id}     une demande privée     (auteur et admin)
//        publicQueue/{id}  statut et délais       (lecture publique)
//        spools/{id}       une bobine            (admin)
//        config/public     { pricing, stockColors } (lecture publique)
//        config/private    { webhookUrl, lastAdminSeen } (admin)
//        queue/main        ANCIEN document unique, lu une fois pour migrer
//   2. localStorage (fallback) — mode hors-ligne / mono-utilisateur, un seul
//      objet { requests, spools, adminPin, webhookUrl, lastAdminSeen, pricing }.
//
// API exposée :
//   subscribe({ admin }, onChange) : renvoie un unsubscribe(). `onChange`
//       reçoit l'état complet { requests, spools, adminPin, webhookUrl,
//       lastAdminSeen, pricing }. `admin` active les lectures réservées.
//   addRequest(req) / updateRequest(id, patch) / deleteRequest(id)
//   swapRequests(idA, idB)             échange la position de deux demandes
//   addSpool(spool) / updateSpool(id, patch) / deleteSpool(id)
//   setConfig(patch)                   pricing | webhookUrl | lastAdminSeen | adminPin

import {
  collection, doc, onSnapshot, query, orderBy, where, setDoc, getDoc,
  writeBatch, serverTimestamp, getDocFromServer, getDocsFromServer, runTransaction,
} from 'firebase/firestore';
import { db, isFirebaseEnabled } from '../firebase/config';
import { availableSpoolColors } from './spools';
import { uid } from './utils';
import { publicQueueFields } from './schedule';

const LOCAL_KEY = 'creality_k2_queue_v1';

const DEFAULT_STATE = {
  requests: [],
  publicQueue: [],
  spools: [],
  adminPin: null,
  webhookUrl: '',
  lastAdminSeen: 0,
  pricing: null,
  stockColors: null,
};

const normalize = (raw) => ({ ...DEFAULT_STATE, ...(raw || {}) });

// Les champs de config qui vivent dans `config/public` vs `config/private`.
const PUBLIC_CONFIG_KEYS = ['pricing'];
const PRIVATE_CONFIG_KEYS = ['webhookUrl', 'lastAdminSeen'];

const pick = (obj, keys) =>
  Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));

// ---- localStorage backend ----

const localBackend = (() => {
  const listeners = new Set();

  const read = () => {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      return normalize(raw ? JSON.parse(raw) : null);
    } catch {
      return normalize(null);
    }
  };

  const mutate = async (fn) => {
    const next = fn(read());
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    listeners.forEach((l) => l(next));
  };

  return {
    subscribe(_opts, onChange) {
      listeners.add(onChange);
      onChange(read());
      // Synchronise les autres onglets du même navigateur.
      const handler = (e) => {
        if (e.key === LOCAL_KEY) onChange(read());
      };
      window.addEventListener('storage', handler);
      return () => {
        listeners.delete(onChange);
        window.removeEventListener('storage', handler);
      };
    },
    addRequest: (req) => mutate((s) => ({ ...s, requests: [...s.requests, req] })),
    updateRequest: (id, patch) => mutate((s) => ({
      ...s,
      requests: s.requests.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    })),
    deleteRequest: (id) => mutate((s) => ({ ...s, requests: s.requests.filter((r) => r.id !== id) })),
    swapRequests: (idA, idB) => mutate((s) => {
      const requests = [...s.requests];
      const a = requests.findIndex((r) => r.id === idA);
      const b = requests.findIndex((r) => r.id === idB);
      if (a === -1 || b === -1) return s;
      [requests[a], requests[b]] = [requests[b], requests[a]];
      return { ...s, requests };
    }),
    addSpool: (spool) => mutate((s) => ({ ...s, spools: [...s.spools, spool] })),
    updateSpool: (id, patch) => mutate((s) => ({
      ...s,
      spools: s.spools.map((sp) => (sp.id === id ? { ...sp, ...patch } : sp)),
    })),
    deleteSpool: (id) => mutate((s) => ({ ...s, spools: s.spools.filter((sp) => sp.id !== id) })),
    setConfig: (patch) => mutate((s) => ({ ...s, ...patch })),
  };
})();

// ---- Firestore backend ----

const BATCH_LIMIT = 400; // marge sous la limite de 500 opérations par batch

// Migration unique, exécutée par le propriétaire : copie l'ancien document
// `queue/main` vers les nouvelles collections. L'ancien document n'est ni
// modifié ni supprimé (sauvegarde). Idempotente grâce au marqueur
// `config/migration`.
async function migrateLegacyQueue() {
  const markerRef = doc(db, 'config', 'migration');
  if ((await getDoc(markerRef)).exists()) return;

  const legacySnap = await getDoc(doc(db, 'queue', 'main'));
  const legacy = legacySnap.exists() ? legacySnap.data() : null;

  const ops = [];
  if (legacy) {
    (legacy.requests || []).forEach((r, i) => {
      ops.push([doc(db, 'requests', r.id), { ...r, order: i }]);
    });
    (legacy.spools || []).forEach((s) => ops.push([doc(db, 'spools', s.id), s]));
    ops.push([doc(db, 'config', 'public'), { pricing: legacy.pricing || null }]);
    ops.push([doc(db, 'config', 'private'), {
      webhookUrl: legacy.webhookUrl || '',
      lastAdminSeen: legacy.lastAdminSeen || 0,
    }]);
  }

  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    ops.slice(i, i + BATCH_LIMIT).forEach(([ref, data]) => {
      if (ref.path === 'config/public') batch.set(ref, data, { mergeFields: ['pricing'] });
      else batch.set(ref, data);
    });
    await batch.commit();
  }

  await setDoc(markerRef, {
    migratedAt: serverTimestamp(),
    requests: legacy?.requests?.length || 0,
    spools: legacy?.spools?.length || 0,
  });
}

let migration;
function ensureLegacyMigration() {
  migration ??= migrateLegacyQueue().catch((error) => {
    migration = undefined;
    throw error;
  });
  return migration;
}

const requestRef = (id) => doc(db, 'requests', id);
const publicQueueRef = (id) => doc(db, 'publicQueue', id);

// Migration idempotente et reprenable des demandes et pièces jointes historiques.
// Chaque transaction relit la demande pour ne pas republier un état dépassé.
async function migratePublicQueue() {
  await ensureLegacyMigration();
  const marker = doc(db, 'config', 'publicQueueMigration');
  if ((await getDocFromServer(marker)).exists()) return;

  const previous = await getDocsFromServer(collection(db, 'requests'));
  const fileReferences = new Map();
  for (const entry of previous.docs) {
    const fileId = entry.data().file?.fileId;
    if (fileId && !entry.data().file.private) {
      fileReferences.set(fileId, (fileReferences.get(fileId) ?? 0) + 1);
    }
  }
  for (let i = 0; i < previous.docs.length; i += 10) {
    await Promise.all(previous.docs.slice(i, i + 10).map(({ id }) =>
      runTransaction(db, async (transaction) => {
        const request = (await transaction.get(requestRef(id))).data();
        if (!request) return;
        const fileRef = request.ownerUid && !request.file?.private && fileReferences.get(request.file?.fileId) === 1
          ? doc(db, 'files', request.file.fileId) : null;
        const file = fileRef ? (await transaction.get(fileRef)).data() : null;
        if (file && !file.ownerUid) transaction.update(fileRef, { ownerUid: request.ownerUid });
        transaction.set(publicQueueRef(id), publicQueueFields(request));
      }),
    ));
  }
  await setDoc(marker, { migratedAt: serverTimestamp() });
}

// Le document de révision protège le calcul du stock public lorsqu'un autre
// onglet modifie les bobines entre la lecture de la collection et l'écriture.
// La projection n'est publiée que si les couleurs disponibles changent.
async function writeStock(change) {
  await ensureLegacyMigration();
  const revisionRef = doc(db, 'config', 'stock');
  const publicRef = doc(db, 'config', 'public');
  const spoolRef = change ? doc(db, 'spools', change.id) : null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const revision = (await getDocFromServer(revisionRef)).data()?.revision;
    if (!change && revision) return;

    const snapshot = await getDocsFromServer(collection(db, 'spools'));
    const spools = new Map(snapshot.docs.map(d => [d.id, d.data()]));
    const before = availableSpoolColors([...spools.values()]);
    if (change?.patch) {
      if (!change.create && !spools.has(change.id)) return;
      spools.set(change.id, { ...spools.get(change.id), ...change.patch });
    } else if (change) {
      spools.delete(change.id);
    }
    const after = availableSpoolColors([...spools.values()]);

    const saved = await runTransaction(db, async (transaction) => {
      const current = (await transaction.get(revisionRef)).data()?.revision;
      if (current !== revision) return false;

      if (change?.patch) transaction.set(spoolRef, change.patch, { merge: !change.create });
      else if (change) transaction.delete(spoolRef);
      if (!revision || JSON.stringify(before) !== JSON.stringify(after)) {
        transaction.set(publicRef, { stockColors: after }, { mergeFields: ['stockColors'] });
      }
      transaction.set(revisionRef, { revision: uid() });
      return true;
    });
    if (saved) return;
  }
  throw new Error('Le stock a changé pendant la mise à jour. Réessaie.');
}

const firestoreBackend = {
  subscribe({ admin = false, ownerUid } = {}, onChange) {
    const state = { ...DEFAULT_STATE };
    const ready = { queue: false, public: false };
    const emit = () => {
      if (ready.queue && ready.public) onChange({ ...state });
    };
    const unsubs = [];

    // NE PAS réinitialiser l'état à vide sur erreur : une erreur transitoire
    // (réseau coupé, token expiré) ne doit pas effacer les données affichées.
    const listen = (ref, onData, label) => {
      unsubs.push(onSnapshot(ref, onData, (err) => {
        console.warn(`Firestore subscribe error [${label}] (état conservé):`, err);
      }));
    };

    listen(query(collection(db, 'publicQueue'), orderBy('order')), (snap) => {
      state.publicQueue = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      ready.queue = true;
      emit();
    }, 'publicQueue');

    if (admin || ownerUid) {
      const requests = collection(db, 'requests');
      listen(admin ? requests : query(requests, where('ownerUid', '==', ownerUid)), (snap) => {
        state.requests = snap.docs.map(d => ({ ...d.data(), id: d.id }))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
        emit();
      }, 'requests');
    }

    listen(doc(db, 'config', 'public'), (snap) => {
      const config = snap.data();
      state.pricing = config?.pricing ?? null;
      state.stockColors = config?.stockColors ?? null;
      ready.public = true;
      emit();
    }, 'config/public');

    if (admin) {
      listen(collection(db, 'spools'), (snap) => {
        state.spools = snap.docs.map((d) => d.data());
        emit();
      }, 'spools');

      listen(doc(db, 'config', 'private'), (snap) => {
        const d = snap.exists() ? snap.data() : {};
        state.webhookUrl = d.webhookUrl || '';
        state.lastAdminSeen = d.lastAdminSeen || 0;
        emit();
      }, 'config/private');

      writeStock()
        .catch((e) => console.warn('Initialisation du stock ou migration Firestore échouée:', e));
      migratePublicQueue()
        .catch((e) => console.warn('Initialisation de la file publique échouée:', e));
    }

    return () => unsubs.forEach((u) => u());
  },

  addRequest(req) {
    const batch = writeBatch(db);
    batch.set(requestRef(req.id), req);
    batch.set(publicQueueRef(req.id), publicQueueFields(req));
    return batch.commit();
  },

  updateRequest(id, patch) {
    return runTransaction(db, async (transaction) => {
      const ref = requestRef(id);
      const current = (await transaction.get(ref)).data();
      if (!current) throw new Error('Demande introuvable.');
      transaction.update(ref, patch);
      transaction.set(publicQueueRef(id), publicQueueFields({ ...current, ...patch }));
    });
  },

  deleteRequest(id) {
    const batch = writeBatch(db);
    batch.delete(requestRef(id));
    batch.delete(publicQueueRef(id));
    return batch.commit();
  },

  swapRequests(idA, idB) {
    return runTransaction(db, async (transaction) => {
      const a = requestRef(idA);
      const b = requestRef(idB);
      const [first, second] = await Promise.all([transaction.get(a), transaction.get(b)]);
      if (!first.exists() || !second.exists()) return;
      const nextA = { ...first.data(), order: second.data().order ?? 0 };
      const nextB = { ...second.data(), order: first.data().order ?? 0 };
      transaction.update(a, { order: nextA.order });
      transaction.update(b, { order: nextB.order });
      transaction.set(publicQueueRef(idA), publicQueueFields(nextA));
      transaction.set(publicQueueRef(idB), publicQueueFields(nextB));
    });
  },

  addSpool: (spool) => writeStock({ id: spool.id, patch: spool, create: true }),
  updateSpool: (id, patch) => writeStock({ id, patch }),
  deleteSpool: (id) => writeStock({ id }),

  async setConfig(patch) {
    const pub = pick(patch, PUBLIC_CONFIG_KEYS);
    const priv = pick(patch, PRIVATE_CONFIG_KEYS);
    const writes = [];
    if (Object.keys(pub).length) {
      writes.push(setDoc(doc(db, 'config', 'public'), pub, { mergeFields: Object.keys(pub) }));
    }
    if (Object.keys(priv).length) writes.push(setDoc(doc(db, 'config', 'private'), priv, { merge: true }));
    await Promise.all(writes);
  },
};

export const storage = isFirebaseEnabled ? firestoreBackend : localBackend;
export const backendName = isFirebaseEnabled ? 'cloud' : 'local';
