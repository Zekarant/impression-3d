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
  adminPin: null,
  webhookUrl: '',
  lastAdminSeen: 0,
  pricing: null,
};

const normalize = (raw) => ({ ...DEFAULT_STATE, ...(raw || {}) });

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
        console.warn('Firestore subscribe error, falling back to local:', err);
        onChange(normalize(null));
      },
    );
  },
  async save(data) {
    const ref = doc(db, FIRESTORE_DOC);
    await setDoc(ref, data, { merge: false });
  },
};

export const storage = isFirebaseEnabled ? firestoreBackend : localBackend;
export const backendName = isFirebaseEnabled ? 'cloud' : 'local';
