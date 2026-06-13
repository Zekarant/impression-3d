// Abstraction de persistance.
//
// Deux backends interchangeables :
//   1. Firestore — sync temps réel multi-utilisateurs (si Firebase configuré).
//      Toute la queue tient dans un seul document `queue/main`.
//   2. localStorage (fallback) — mode hors-ligne / mono-utilisateur.
//
// API exposée :
//   subscribe(onChange) : s'abonne aux changements, renvoie un unsubscribe()
//   save(data)          : persiste l'état complet

import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, isFirebaseEnabled } from '../firebase/config';

const LOCAL_KEY = 'creality_k2_queue_v1';
const FIRESTORE_DOC = 'queue/main';

const DEFAULT_STATE = {
  requests: [],
  spools: [],
  adminPin: null,
  webhookUrl: '',
  lastAdminSeen: 0,
  pricing: null,
};

const normalize = (raw) => ({ ...DEFAULT_STATE, ...(raw || {}) });

// Firestore refuse tout document > 1 Mio. On garde une marge de sécurité et on
// lève une erreur explicite AVANT l'écriture, plutôt que de laisser setDoc
// échouer silencieusement (ce qui faisait « disparaître » les données).
const FIRESTORE_MAX_BYTES = 1_000_000;

class DocTooLargeError extends Error {
  constructor(bytes) {
    super(
      `Document trop volumineux pour Firestore (${Math.round(bytes / 1024)} ko > ` +
      `${Math.round(FIRESTORE_MAX_BYTES / 1024)} ko). ` +
      `Un fichier joint est probablement stocké en base64 dans la file. ` +
      `Vérifie que les fichiers passent bien par la collection Firestore "files".`,
    );
    this.name = 'DocTooLargeError';
  }
}

const assertWithinLimit = (data) => {
  const bytes = new Blob([JSON.stringify(data)]).size;
  if (bytes > FIRESTORE_MAX_BYTES) throw new DocTooLargeError(bytes);
};

// ---- localStorage backend ----

const localBackend = {
  subscribe(onChange) {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      onChange(normalize(raw ? JSON.parse(raw) : null));
    } catch {
      onChange(normalize(null));
    }
    const handler = (e) => {
      if (e.key !== LOCAL_KEY) return;
      try {
        onChange(normalize(e.newValue ? JSON.parse(e.newValue) : null));
      } catch {
        onChange(normalize(null));
      }
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  },
  async save(data) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
  },
};

// ---- Firestore backend ----

const firestoreBackend = {
  subscribe(onChange) {
    const ref = doc(db, FIRESTORE_DOC);
    return onSnapshot(
      ref,
      (snap) => onChange(normalize(snap.exists() ? snap.data() : null)),
      (err) => {
        // NE PAS réinitialiser l'état à vide ici : une erreur transitoire
        // (réseau coupé, token expiré, règles momentanément refusées) ne doit
        // pas effacer les données affichées ni risquer un écrasement à vide.
        // On loggue et on laisse le dernier état connu en place.
        console.warn('Firestore subscribe error (état conservé):', err);
      },
    );
  },
  async save(data) {
    assertWithinLimit(data);
    const ref = doc(db, FIRESTORE_DOC);
    await setDoc(ref, data, { merge: false });
  },
};

export const storage = isFirebaseEnabled ? firestoreBackend : localBackend;
export const backendName = isFirebaseEnabled ? 'cloud' : 'local';
