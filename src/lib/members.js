// Profils utilisateurs persistés dans Firestore (collection `users`).
// À chaque connexion, on upsert le profil du user dans son propre document
// (`users/{uid}`). Ainsi l'admin peut voir qui s'est inscrit, depuis quand,
// et qui s'est connecté récemment.

import {
  collection, doc, onSnapshot, query, orderBy, setDoc, serverTimestamp,
} from 'firebase/firestore';
import { db, isFirebaseEnabled } from '../firebase/config';

export async function upsertUserProfile(user) {
  if (!isFirebaseEnabled || !user) return;
  try {
    await setDoc(
      doc(db, 'users', user.uid),
      {
        uid: user.uid,
        displayName: user.displayName || null,
        email: user.email || null,
        photoURL: user.photoURL || null,
        lastSeenAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (e) {
    console.warn('upsertUserProfile failed:', e);
  }
}

export function subscribeMembers(onChange) {
  if (!isFirebaseEnabled) {
    onChange([]);
    return () => {};
  }
  const q = query(collection(db, 'users'), orderBy('displayName'));
  return onSnapshot(
    q,
    (snap) => onChange(snap.docs.map((d) => d.data())),
    (err) => {
      console.warn('subscribeMembers error:', err);
      onChange([]);
    },
  );
}
