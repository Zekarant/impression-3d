// Abstraction de persistance.
//
// Deux backends interchangeables, même API :
//   1. Firestore — sync temps réel multi-utilisateurs (si Firebase configuré).
//      Données découpées en collections pour pouvoir appliquer des règles de
//      sécurité par rôle (voir firestore.rules) :
//        requests/{id}     une demande           (lecture publique)
//        spools/{id}       une bobine            (admin)
//        config/public     { pricing }           (lecture publique)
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
  collection, doc, onSnapshot, query, orderBy, setDoc, deleteDoc, getDoc,
  writeBatch, serverTimestamp,
} from 'firebase/firestore';
import { db, isFirebaseEnabled } from '../firebase/config';

const LOCAL_KEY = 'creality_k2_queue_v1';

const DEFAULT_STATE = {
  requests: [],
  spools: [],
  adminPin: null,
  webhookUrl: '',
  lastAdminSeen: 0,
  pricing: null,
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
    ops.slice(i, i + BATCH_LIMIT).forEach(([ref, data]) => batch.set(ref, data));
    await batch.commit();
  }

  await setDoc(markerRef, {
    migratedAt: serverTimestamp(),
    requests: legacy?.requests?.length || 0,
    spools: legacy?.spools?.length || 0,
  });
}

const firestoreBackend = {
  subscribe({ admin = false } = {}, onChange) {
    const state = { ...DEFAULT_STATE };
    const ready = { requests: false, public: false };
    const emit = () => {
      if (ready.requests && ready.public) onChange({ ...state });
    };
    const unsubs = [];

    // NE PAS réinitialiser l'état à vide sur erreur : une erreur transitoire
    // (réseau coupé, token expiré) ne doit pas effacer les données affichées.
    const listen = (ref, onData, label) => {
      unsubs.push(onSnapshot(ref, onData, (err) => {
        console.warn(`Firestore subscribe error [${label}] (état conservé):`, err);
      }));
    };

    listen(query(collection(db, 'requests'), orderBy('order')), (snap) => {
      state.requests = snap.docs.map((d) => d.data());
      ready.requests = true;
      emit();
    }, 'requests');

    listen(doc(db, 'config', 'public'), (snap) => {
      state.pricing = snap.exists() ? snap.data().pricing || null : null;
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

      migrateLegacyQueue().catch((e) => console.warn('Migration de queue/main échouée:', e));
    }

    return () => unsubs.forEach((u) => u());
  },

  addRequest: (req) => setDoc(doc(db, 'requests', req.id), req),
  updateRequest: (id, patch) => setDoc(doc(db, 'requests', id), patch, { merge: true }),
  deleteRequest: (id) => deleteDoc(doc(db, 'requests', id)),

  async swapRequests(idA, idB) {
    // Échange les valeurs `order` en une seule écriture atomique.
    const [a, b] = await Promise.all([
      getDoc(doc(db, 'requests', idA)),
      getDoc(doc(db, 'requests', idB)),
    ]);
    if (!a.exists() || !b.exists()) return;
    const batch = writeBatch(db);
    batch.update(a.ref, { order: b.data().order });
    batch.update(b.ref, { order: a.data().order });
    await batch.commit();
  },

  addSpool: (spool) => setDoc(doc(db, 'spools', spool.id), spool),
  updateSpool: (id, patch) => setDoc(doc(db, 'spools', id), patch, { merge: true }),
  deleteSpool: (id) => deleteDoc(doc(db, 'spools', id)),

  async setConfig(patch) {
    const pub = pick(patch, PUBLIC_CONFIG_KEYS);
    const priv = pick(patch, PRIVATE_CONFIG_KEYS);
    const writes = [];
    if (Object.keys(pub).length) writes.push(setDoc(doc(db, 'config', 'public'), pub, { merge: true }));
    if (Object.keys(priv).length) writes.push(setDoc(doc(db, 'config', 'private'), priv, { merge: true }));
    await Promise.all(writes);
  },
};

export const storage = isFirebaseEnabled ? firestoreBackend : localBackend;
export const backendName = isFirebaseEnabled ? 'cloud' : 'local';
