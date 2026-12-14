// Abstraction de persistance.
//
// Deux backends interchangeables, même API :
//   1. Firestore — sync temps réel multi-utilisateurs (si Firebase configuré).
//      Données découpées en collections pour pouvoir appliquer des règles de
//      sécurité par rôle (voir firestore.rules) :
//        requests/{id}     une demande privée     (auteur et admin)
//        publicQueue/{id}  statut et délais       (lecture publique)
//        publicReviews/{id} avis anonyme consenti, choisi par l'admin (lecture publique)
//        spools/{id}       une bobine            (admin)
//        config/public     { pricing, stockColors, queuePausedUntil } (lecture publique)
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
//   swapRequests(idA, idB) / reorderQueue(move)
//   addSpool(spool) / updateSpool(id, patch) / deleteSpool(id)
//   setConfig(patch)                   pricing | queuePausedUntil | webhookUrl | lastAdminSeen | adminPin

import {
  collection, doc, onSnapshot, query, orderBy, where, limit, setDoc, getDoc, updateDoc, deleteDoc,
  writeBatch, serverTimestamp, getDocFromServer, getDocsFromServer, runTransaction,
  getAggregateFromServer, count, average,
} from 'firebase/firestore';
import { auth, db, isFirebaseEnabled } from '../firebase/config';
import { isAdminEmail } from '../constants/admin';
import { availableSpoolColors, combineSpoolStock, computeRefunds } from './spools';
import { uid } from './utils';
import { assertQueueCanStart, publicQueueFields } from './schedule';
import { assertQueueMoveRequest, compareQueueOrder } from './queue-order';
import { assertRequestVersion, requestEditPatch } from './request-edits';
import { buildPrintOutcome } from './print-outcome';
import { assertPaymentVersion } from './payments';
import { applyLocalStatusChange, statusAuditEntry } from './status-audit';
import { buildFeedback, buildPublicReview, HOME_REVIEW_LIMIT } from './feedback';
import { buildGalleryText } from './gallery';
import { canAttachCompletionPhoto, hasPhotoConsent } from './completion-photo-access';
import { batchCompletionPatch, printedQuantityPatch } from './batch-progress';
import { findPreviousPrintRecipe, updatePrintRecipe } from './print-recipe';

const LOCAL_KEY = 'creality_k2_queue_v1';
export const MAX_MESSAGE_LENGTH = 1000;

const DEFAULT_STATE = {
  requests: [],
  publicQueue: [],
  publicReviews: [],
  spools: [],
  printRecipes: {},
  adminPin: null,
  webhookUrl: '',
  lastAdminSeen: 0,
  pricing: null,
  stockColors: null,
  queuePausedUntil: null,
};

const normalize = (raw) => ({ ...DEFAULT_STATE, ...(raw || {}) });

// Les champs de config qui vivent dans `config/public` vs `config/private`.
const PUBLIC_CONFIG_KEYS = ['pricing', 'queuePausedUntil'];
const PRIVATE_CONFIG_KEYS = ['webhookUrl', 'lastAdminSeen'];

const pick = (obj, keys) =>
  Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));

const isFilamentRefund = (request, patch) => request?.filamentUsed?.length && patch.filamentUsed?.length === 0;

// ---- localStorage backend ----

const localBackend = (() => {
  const listeners = new Set();

  const read = () => {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      const state = normalize(raw ? JSON.parse(raw) : null);
      return { ...state, requests: [...state.requests].sort(compareQueueOrder) };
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
    updateRequest: (id, patch, expected) => mutate((s) => {
      const current = s.requests.find(r => r.id === id);
      if (!current) {
        if ('paid' in patch) throw new Error('Demande introuvable.');
        return s;
      }
      assertRequestVersion(current, expected);
      if ('paid' in patch) assertPaymentVersion(current, expected);
      if (patch.status === 'printing' && current.status !== 'printing') assertQueueCanStart(s.queuePausedUntil, Date.now());
      const refunds = isFilamentRefund(current, patch)
        ? new Map(computeRefunds(current.filamentUsed, s.spools).map(refund => [refund.id, refund]))
        : null;
      return {
        ...s,
        requests: s.requests.map(r => r.id === id ? applyLocalStatusChange(r, patch, uid(), Date.now()) : r),
        spools: refunds ? s.spools.map(spool => ({ ...spool, ...refunds.get(spool.id) })) : s.spools,
      };
    }),
    deleteRequest: (id) => mutate((s) => {
      const printRecipes = { ...s.printRecipes };
      delete printRecipes[id];
      return { ...s, printRecipes, requests: s.requests.filter(r => r.id !== id) };
    }),
    async loadPrintRecipe(request) {
      const { requests, printRecipes } = read();
      const previous = await findPreviousPrintRecipe(request, id => requests.find(source => source.id === id), id => printRecipes[id]);
      return { own: printRecipes[request.id] ?? null, previous };
    },
    async savePrintRecipe(id, draft, expectedRevision) {
      let saved;
      await mutate(s => {
        const request = s.requests.find(entry => entry.id === id);
        if (!request) throw new Error('Demande introuvable.');
        saved = updatePrintRecipe(request, s.printRecipes[id], draft, expectedRevision);
        return { ...s, printRecipes: { ...s.printRecipes, [id]: saved } };
      });
      return saved;
    },
    setPrintedQuantity: (expected, quantity) => mutate((s) => {
      const current = s.requests.find(r => r.id === expected.id);
      if (!current) throw new Error('Demande introuvable.');
      assertRequestVersion(current, expected);
      const patch = printedQuantityPatch(current, expected, quantity);
      return { ...s, requests: s.requests.map(r => r.id === expected.id ? { ...r, ...patch } : r) };
    }),
    subscribeStatusHistory(id, onChange) {
      return this.subscribe({}, state => onChange(state.requests.find(r => r.id === id)?.statusHistory ?? []));
    },
    loadReviewSummary: async () => ({ count: 0, average: null }),
    hasLegacyBackup: async () => false,
    loadPublicReviewRatings: async () => [],
    withFeedback: async () => new Set(),
    // La galerie n'existe qu'en mode cloud (photos trop lourdes pour localStorage).
    subscribeGallery(onChange) {
      onChange([]);
      return () => {};
    },
    swapRequests: (idA, idB) => mutate((s) => {
      const requests = [...s.requests];
      const a = requests.findIndex((r) => r.id === idA);
      const b = requests.findIndex((r) => r.id === idB);
      if (a === -1 || b === -1) return s;
      [requests[a], requests[b]] = [requests[b], requests[a]];
      return { ...s, requests };
    }),
    reorderQueue: ({ expected, updates }) => mutate((s) => {
      const byId = new Map(s.requests.map(request => [request.id, request]));
      for (const entry of expected) assertQueueMoveRequest(byId.get(entry.id), entry);
      for (const { id, order } of updates) byId.set(id, { ...byId.get(id), order });
      return { ...s, requests: [...byId.values()].sort(compareQueueOrder) };
    }),
    addSpool: (spool) => mutate((s) => {
      const byId = new Map(s.spools.map(entry => [entry.id, entry]));
      const combined = combineSpoolStock(s.spools, spool);
      byId.set(combined.id, combined);
      return { ...s, spools: [...byId.values()] };
    }),
    updateSpool: (id, patch) => mutate((s) => ({
      ...s,
      spools: s.spools.map((sp) => (sp.id === id ? { ...sp, ...patch } : sp)),
    })),
    deleteSpool: (id) => mutate((s) => ({ ...s, spools: s.spools.filter((sp) => sp.id !== id) })),
    setConfig: (patch) => mutate((s) => ({ ...s, ...patch })),
    async recordPrintOutcome(expected, rows, failed) {
      let outcome;
      await mutate((s) => {
        const current = s.requests.find(r => r.id === expected.id);
        if (!current) throw new Error('Demande introuvable.');
        const stock = new Map(s.spools.map(spool => [spool.id, spool]));
        const { patches, requestPatch, result } = buildPrintOutcome(current, expected, rows, Date.now(), stock, failed);
        outcome = result;
        for (const { id, remainingGrams } of patches) stock.set(id, { ...stock.get(id), remainingGrams });
        return {
          ...s,
          spools: [...stock.values()],
          requests: s.requests.map(r => r.id === expected.id ? applyLocalStatusChange(r, requestPatch, uid(), Date.now()) : r),
        };
      });
      return outcome;
    },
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
const photoRef = (id) => doc(db, 'requests', id, 'photos', 'completion');
const messagesRef = (id) => collection(db, 'requests', id, 'messages');
const statusHistoryRef = (id) => collection(db, 'requests', id, 'statusHistory');
const notificationDeliveryRef = (id) => collection(db, 'requests', id, 'notificationDelivery');
const printRecipeRef = (id) => doc(db, 'requests', id, 'printRecipes', 'settings');
const feedbackRef = (id) => doc(db, 'requests', id, 'feedback', 'print');
const publicReviewRef = (id) => doc(db, 'publicReviews', id);
const galleryPhotoRef = (id) => doc(db, 'galleryPhotos', id);

const readPrintRecipe = async id => (await getDocFromServer(printRecipeRef(id))).data();

function writeCompletionPhoto(writer, id, image) {
  const version = uid();
  writer.set(photoRef(id), { image, version });
  return { hasCompletionPhoto: true, completionPhotoVersion: version };
}

function writeCloudRequest(transaction, id, current, patch, photo) {
  let next = { ...patch, ...batchCompletionPatch(current, patch.status) };
  if (photo) {
    next = { ...next, ...writeCompletionPhoto(transaction, id, photo) };
  } else if (current.hasCompletionPhoto && patch.status && !['completed', 'picked_up'].includes(patch.status)) {
    transaction.delete(photoRef(id));
    next = { ...next, hasCompletionPhoto: false, completionPhotoVersion: null };
  }
  if (next.status && next.status !== current.status) {
    const user = auth.currentUser;
    if (!user) throw new Error('Connecte-toi pour modifier le statut.');
    const audit = doc(statusHistoryRef(id));
    const actor = {
      uid: user.uid,
      email: user.email ?? null,
      role: user.emailVerified && isAdminEmail(user.email) ? 'admin' : 'requester',
    };
    transaction.set(audit, statusAuditEntry(current, next, actor, serverTimestamp()));
    next = { ...next, lastStatusChangeId: audit.id };
  }
  transaction.update(requestRef(id), next);
  transaction.set(publicQueueRef(id), publicQueueFields({ ...current, ...next }));
}

function changeCloudRequest(id, apply, photo) {
  return runTransaction(db, async (transaction) => {
    const ref = requestRef(id);
    const current = (await transaction.get(ref)).data();
    if (!current) throw new Error('Demande introuvable.');
    const patch = await apply(current, transaction);
    if (!Object.keys(patch).length) return;
    writeCloudRequest(transaction, id, current, patch, photo);
  });
}

async function reportRequestConflict(id, expected, operation) {
  try {
    return await operation;
  } catch (error) {
    if (expected && error.code === 'permission-denied') {
      // Si un autre onglet a déjà validé la transition, les règles peuvent
      // refuser l’entrée devenue obsolète avant le contrôle de version.
      const current = await getDocFromServer(requestRef(id)).then(snapshot => snapshot.data(), () => null);
      if (current) assertRequestVersion(current, expected);
    }
    throw error;
  }
}

async function deleteRequestEntries(ref) {
  const page = query(ref, limit(BATCH_LIMIT));
  while (true) {
    const snapshot = await getDocsFromServer(page);
    if (snapshot.empty) return;
    const batch = writeBatch(db);
    snapshot.docs.forEach(entry => batch.delete(entry.ref));
    await batch.commit();
    if (snapshot.size < BATCH_LIMIT) return;
  }
}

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
async function transactStock(apply, initializeOnly = false) {
  await ensureLegacyMigration();
  const revisionRef = doc(db, 'config', 'stock');
  const publicRef = doc(db, 'config', 'public');

  for (let attempt = 0; attempt < 5; attempt++) {
    const revision = (await getDocFromServer(revisionRef)).data()?.revision;
    if (initializeOnly && revision) return;

    const snapshot = await getDocsFromServer(collection(db, 'spools'));
    const saved = await runTransaction(db, async (transaction) => {
      const current = (await transaction.get(revisionRef)).data()?.revision;
      if (current !== revision) return false;

      const spools = new Map(snapshot.docs.map(d => [d.id, d.data()]));
      const before = availableSpoolColors([...spools.values()]);
      const { changed, result } = await apply(transaction, spools);
      const after = availableSpoolColors([...spools.values()]);
      if (!revision || JSON.stringify(before) !== JSON.stringify(after)) {
        transaction.set(publicRef, { stockColors: after }, { mergeFields: ['stockColors'] });
      }
      if (!revision || changed) transaction.set(revisionRef, { revision: uid() });
      return { result };
    });
    if (saved) return saved.result;
  }
  throw new Error('Le stock a changé pendant la mise à jour. Réessaie.');
}

function writeStock(change) {
  return transactStock((transaction, spools) => {
    if (!change) return { changed: false };
    const ref = doc(db, 'spools', change.id);
    if (change.patch) {
      if (!spools.has(change.id)) return { changed: false };
      spools.set(change.id, { ...spools.get(change.id), ...change.patch });
      transaction.set(ref, change.patch, { merge: true });
    } else {
      spools.delete(change.id);
      transaction.delete(ref);
    }
    return { changed: true };
  }, !change);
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

    // Ne bloque pas le premier rendu : l'accueil s'affiche sans les avis.
    listen(query(collection(db, 'publicReviews'), orderBy('publishedAt', 'desc'), limit(HOME_REVIEW_LIMIT)), (snap) => {
      state.publicReviews = snap.docs.map(d => {
        const { rating, comment, publishedAt } = d.data({ serverTimestamps: 'estimate' });
        return { id: d.id, rating, comment, publishedAt: publishedAt?.toMillis() ?? null };
      });
      emit();
    }, 'publicReviews');

    if (admin || ownerUid) {
      const requests = collection(db, 'requests');
      listen(admin ? requests : query(requests, where('ownerUid', '==', ownerUid)), (snap) => {
        state.requests = snap.docs.map(d => ({ ...d.data(), id: d.id }))
          .sort(compareQueueOrder);
        emit();
      }, 'requests');
    }

    listen(doc(db, 'config', 'public'), (snap) => {
      const config = snap.data();
      state.pricing = config?.pricing ?? null;
      state.stockColors = config?.stockColors ?? null;
      state.queuePausedUntil = config?.queuePausedUntil ?? null;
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

  updateRequest(id, patch, expected) {
    const validate = async (current, transaction) => {
      assertRequestVersion(current, expected);
      if ('paid' in patch) assertPaymentVersion(current, expected);
      if (patch.status === 'printing' && current.status !== 'printing') {
        const config = await transaction.get(doc(db, 'config', 'public'));
        assertQueueCanStart(config.data()?.queuePausedUntil, Date.now());
      }
    };
    if (isFilamentRefund(expected, patch)) {
      return reportRequestConflict(id, expected, transactStock(async (transaction, spools) => {
        const ref = requestRef(id);
        const current = (await transaction.get(ref)).data();
        if (!current) throw new Error('Demande introuvable.');
        await validate(current, transaction);
        const refunds = computeRefunds(current.filamentUsed, [...spools.values()]);
        for (const { id, remainingGrams } of refunds) {
          spools.set(id, { ...spools.get(id), remainingGrams });
          transaction.update(doc(db, 'spools', id), { remainingGrams });
        }
        writeCloudRequest(transaction, id, current, patch);
        return { changed: refunds.length > 0 };
      }));
    }
    return reportRequestConflict(id, patch.status ? expected : null, changeCloudRequest(id, async (current, transaction) => {
      await validate(current, transaction);
      return patch;
    }));
  },

  editRequest(expected, changes) {
    return reportRequestConflict(expected.id, expected,
      changeCloudRequest(expected.id, current => requestEditPatch(current, expected, changes)));
  },

  setPrintedQuantity(expected, quantity) {
    return runTransaction(db, async transaction => {
      const ref = requestRef(expected.id);
      const current = (await transaction.get(ref)).data();
      if (!current) throw new Error('Demande introuvable.');
      assertRequestVersion(current, expected);
      const patch = printedQuantityPatch(current, expected, quantity);
      if (Object.keys(patch).length) transaction.update(ref, patch);
    });
  },

  recordPrintOutcome(expected, rows, failed, photo) {
    const now = Date.now();
    if (!failed && rows === null) {
      return reportRequestConflict(expected.id, expected, changeCloudRequest(expected.id, current =>
        buildPrintOutcome(current, expected, null, now, new Map(), false).requestPatch,
      photo)).then(() => ({ used: [], lowSpools: [] }));
    }
    return reportRequestConflict(expected.id, expected, transactStock(async (transaction, spools) => {
      const ref = requestRef(expected.id);
      const current = (await transaction.get(ref)).data();
      if (!current) throw new Error('Demande introuvable.');
      const { patches, requestPatch, result } = buildPrintOutcome(current, expected, rows, now, spools, failed);
      for (const { id, remainingGrams } of patches) {
        spools.set(id, { ...spools.get(id), remainingGrams });
        transaction.update(doc(db, 'spools', id), { remainingGrams });
      }
      writeCloudRequest(transaction, expected.id, current, requestPatch, failed ? null : photo);
      return { changed: patches.length > 0, result };
    }));
  },

  async deleteRequest(id) {
    const batch = writeBatch(db);
    batch.delete(requestRef(id));
    batch.delete(publicQueueRef(id));
    batch.delete(photoRef(id));
    batch.delete(feedbackRef(id));
    batch.delete(printRecipeRef(id));
    batch.delete(publicReviewRef(id));
    await batch.commit();
    try {
      await Promise.all([
        deleteRequestEntries(messagesRef(id)),
        deleteRequestEntries(statusHistoryRef(id)),
        deleteRequestEntries(notificationDeliveryRef(id)),
      ]);
    } catch (error) {
      console.warn('Nettoyage des entrées privées de la demande impossible :', error);
    }
  },

  async loadPrintRecipe(request) {
    const [own, previous] = await Promise.all([
      readPrintRecipe(request.id),
      findPreviousPrintRecipe(request, async id => (await getDocFromServer(requestRef(id))).data(), readPrintRecipe),
    ]);
    return { own: own ?? null, previous };
  },

  savePrintRecipe(id, draft, expectedRevision) {
    return runTransaction(db, async transaction => {
      const recipe = printRecipeRef(id);
      const [request, current] = await Promise.all([
        transaction.get(requestRef(id)), transaction.get(recipe),
      ]);
      if (!request.exists()) throw new Error('Demande introuvable.');
      const saved = updatePrintRecipe(request.data(), current.data(), draft, expectedRevision);
      transaction.set(recipe, saved);
      return saved;
    });
  },

  setCompletionPhoto(expected, image) {
    return runTransaction(db, async transaction => {
      const ref = requestRef(expected.id);
      const current = (await transaction.get(ref)).data();
      if (!canAttachCompletionPhoto(current)) throw new Error('La demande doit être prête ou récupérée.');
      assertRequestVersion(current, expected);
      if ((current.completionPhotoVersion ?? null) !== (expected.completionPhotoVersion ?? null)
        || current.completedAt !== expected.completedAt) {
        throw new Error('La demande ou sa photo a changé. Rouvre la fiche et réessaie.');
      }
      transaction.update(ref, writeCompletionPhoto(transaction, expected.id, image));
    });
  },

  subscribeStatusHistory(id, onChange, onError) {
    return onSnapshot(query(statusHistoryRef(id), orderBy('changedAt', 'desc')), (snapshot) => {
      onChange(snapshot.docs.map(entry => {
        const { changedAt, ...data } = entry.data();
        return { ...data, id: entry.id, changedAt: changedAt?.toMillis() ?? null };
      }));
    }, onError);
  },

  subscribeNotificationDelivery(id, onChange, onError) {
    return onSnapshot(query(notificationDeliveryRef(id), orderBy('attemptedAt', 'desc')), (snapshot) => {
      onChange(snapshot.docs.map(entry => {
        const { attemptedAt, ...data } = entry.data();
        return { ...data, id: entry.id, attemptedAt: attemptedAt.toMillis() };
      }));
    }, onError);
  },

  // Ids, parmi `ids`, dont l'auteur a déjà laissé un retour (rappel d'avis).
  async withFeedback(ids) {
    const found = await Promise.all(ids.map(async id => (await getDocFromServer(feedbackRef(id))).exists() ? id : null));
    return new Set(found.filter(Boolean));
  },

  async loadFeedback(id) {
    const [snapshot, review] = await Promise.all([
      getDocFromServer(feedbackRef(id)), getDocFromServer(publicReviewRef(id)),
    ]);
    if (!snapshot.exists()) return null;
    const { rating, comment, updatedAt, shareConsent = false, photoConsent = false, photoConsentVersion } = snapshot.data();
    return { rating, comment, shareConsent, photoConsent, photoConsentVersion, published: review.exists(), updatedAt: updatedAt?.toMillis() ?? null };
  },

  // L'avis public suit le retour : la note toujours, le commentaire
  // seulement avec le consentement de l'auteur. Un avis masqué par le
  // propriétaire (`reviewHidden` sur la demande) n'est pas republié.
  async saveFeedback(id, rating, comment, shareConsent = false, photoConsent = false, photoVersion = null) {
    const feedback = buildFeedback(rating, comment, shareConsent, photoConsent);
    if (feedback.photoConsent && photoVersion !== null) feedback.photoConsentVersion = photoVersion;
    const hidden = (await getDocFromServer(requestRef(id))).data()?.reviewHidden === true;
    const batch = writeBatch(db);
    batch.set(feedbackRef(id), { ...feedback, updatedAt: serverTimestamp() });
    if (!hidden) batch.set(publicReviewRef(id), { ...buildPublicReview(feedback), publishedAt: serverTimestamp() });
    await batch.commit();
    return { ...feedback, published: !hidden };
  },

  async publishReview(id) {
    const snapshot = await getDocFromServer(feedbackRef(id));
    const review = buildPublicReview(snapshot.exists() ? snapshot.data() : null);
    await setDoc(publicReviewRef(id), { ...review, publishedAt: serverTimestamp() });
  },

  // Moyenne et nombre de notes publiées, calculés par Firestore (une lecture
  // par tranche de 1 000 avis, sans télécharger les avis eux-mêmes).
  async loadReviewSummary() {
    const snapshot = await getAggregateFromServer(collection(db, 'publicReviews'), {
      count: count(), average: average('rating'),
    });
    const { count: total, average: mean } = snapshot.data();
    return { count: total, average: total > 0 ? mean : null };
  },

  // Propriétaire : notes publiées et leur date (évolution dans les statistiques).
  async loadPublicReviewRatings() {
    const snapshot = await getDocsFromServer(collection(db, 'publicReviews'));
    return snapshot.docs.map(entry => ({
      rating: entry.data().rating, publishedAt: entry.data().publishedAt?.toMillis?.() ?? null,
    }));
  },

  // Ancien document unique `queue/main` : sauvegarde d'avant la migration,
  // avec l'ancien PIN en clair. Supprimable seulement une fois migré.
  async hasLegacyBackup() {
    const [legacy, marker] = await Promise.all([
      getDocFromServer(doc(db, 'queue', 'main')), getDocFromServer(doc(db, 'config', 'migration')),
    ]);
    return legacy.exists() && marker.exists();
  },

  async deleteLegacyBackup() {
    if (!(await getDocFromServer(doc(db, 'config', 'migration'))).exists()) {
      throw new Error('La migration n’est pas terminée.');
    }
    await deleteDoc(doc(db, 'queue', 'main'));
  },

  // Propriétaire : publie les avis enregistrés avant la publication
  // automatique (ou restés sans copie publique), sauf ceux qu'il a masqués.
  async publishMissingReviews(requests) {
    let published = 0;
    for (const request of requests) {
      if (request.status !== 'picked_up' || request.reviewHidden === true) continue;
      const [feedback, review] = await Promise.all([
        getDocFromServer(feedbackRef(request.id)), getDocFromServer(publicReviewRef(request.id)),
      ]);
      if (!feedback.exists() || review.exists()) continue;
      await setDoc(publicReviewRef(request.id), { ...buildPublicReview(feedback.data()), publishedAt: serverTimestamp() });
      published += 1;
    }
    return published;
  },

  // Propriétaire : masque un avis pour de bon (même si son auteur le modifie),
  // ou le remet sur l'accueil.
  async setReviewHidden(id, hidden) {
    const batch = writeBatch(db);
    batch.update(requestRef(id), { reviewHidden: hidden });
    if (hidden) {
      batch.delete(publicReviewRef(id));
    } else {
      const snapshot = await getDocFromServer(feedbackRef(id));
      const review = buildPublicReview(snapshot.exists() ? snapshot.data() : null);
      batch.set(publicReviewRef(id), { ...review, publishedAt: serverTimestamp() });
    }
    await batch.commit();
  },

  // ---- Galerie publique (vignette dans `gallery`, photo complète à part) ----

  subscribeGallery(onChange, onError) {
    return onSnapshot(query(collection(db, 'gallery'), orderBy('createdAt', 'desc')), (snapshot) => {
      onChange(snapshot.docs.map(entry => {
        const { title, description, thumb, createdAt } = entry.data({ serverTimestamps: 'estimate' });
        return { id: entry.id, title, description, thumb, createdAt: createdAt?.toMillis() ?? null };
      }));
    }, onError);
  },

  async loadGalleryPhoto(id) {
    const image = (await getDoc(galleryPhotoRef(id))).data()?.image;
    if (typeof image !== 'string') throw new Error('Photo introuvable.');
    return image;
  },

  async addGalleryItem({ title, description }, { thumb, image }, completion) {
    const text = buildGalleryText(title, description);
    const ref = doc(collection(db, 'gallery'));
    const write = writer => {
      writer.set(ref, { ...text, thumb, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      writer.set(galleryPhotoRef(ref.id), { image });
    };
    if (completion) {
      await runTransaction(db, async transaction => {
        const [request, feedback] = await Promise.all([
          transaction.get(requestRef(completion.id)), transaction.get(feedbackRef(completion.id)),
        ]);
        const current = request.data();
        if (!canAttachCompletionPhoto(current) || !hasPhotoConsent(current, feedback.data())
          || (current.completionPhotoVersion ?? null) !== completion.version) {
          throw new Error('Le demandeur doit donner son accord pour cette photo.');
        }
        write(transaction);
      });
    } else {
      const batch = writeBatch(db);
      write(batch);
      await batch.commit();
    }
    return ref.id;
  },

  updateGalleryItem(id, { title, description }) {
    return updateDoc(doc(db, 'gallery', id), { ...buildGalleryText(title, description), updatedAt: serverTimestamp() });
  },

  deleteGalleryItem(id) {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'gallery', id));
    batch.delete(galleryPhotoRef(id));
    return batch.commit();
  },

  subscribeMessages(id, onChange, onError) {
    return onSnapshot(query(messagesRef(id), orderBy('sentAt')), (snapshot) => {
      onChange(snapshot.docs.map(message => {
        const { role, text, sentAt } = message.data({ serverTimestamps: 'estimate' });
        return { id: message.id, role, text, sentAt: sentAt?.toMillis() ?? null };
      }));
    }, onError);
  },

  sendMessage(id, role, text) {
    const body = text.trim();
    if (!body || body.length > MAX_MESSAGE_LENGTH) {
      throw new Error('Le message doit contenir entre 1 et 1 000 caractères.');
    }
    const message = doc(messagesRef(id));
    const batch = writeBatch(db);
    batch.set(message, { role, text: body, sentAt: serverTimestamp() });
    batch.update(requestRef(id), { lastMessage: { id: message.id, role, sentAt: serverTimestamp() } });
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

  reorderQueue({ expected, updates }) {
    return runTransaction(db, async (transaction) => {
      const snapshots = await Promise.all(expected.map(({ id }) => transaction.get(requestRef(id))));
      const current = new Map(snapshots.map((snapshot, index) => {
        const request = snapshot.data();
        assertQueueMoveRequest(request, expected[index]);
        return [snapshot.id, request];
      }));
      for (const { id, order } of updates) {
        transaction.update(requestRef(id), { order });
        transaction.set(publicQueueRef(id), publicQueueFields({ ...current.get(id), order }));
      }
    });
  },

  addSpool(spool) {
    return transactStock((transaction, spools) => {
      const combined = combineSpoolStock([...spools.values()], spool);
      spools.set(combined.id, combined);
      transaction.set(doc(db, 'spools', combined.id), combined);
      return { changed: true };
    });
  },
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
