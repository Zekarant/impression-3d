import { collection, doc, limit, onSnapshot, orderBy, query, setDoc, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { HOME_REVIEW_LIMIT } from '../feedback';
import { compareQueueOrder } from '../queue-order';
import { DEFAULT_STATE } from './state';
import { migratePublicQueue } from './firestore-migrations';
import { writeStock } from './firestore-stock';

// Les champs de config qui vivent dans `config/public` vs `config/private`.
const PUBLIC_CONFIG_KEYS = ['pricing', 'queuePausedUntil'];
const PRIVATE_CONFIG_KEYS = ['webhookUrl', 'lastAdminSeen'];

const pick = (obj, keys) =>
  Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));

export const firestoreConfig = {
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
