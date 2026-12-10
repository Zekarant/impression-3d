import { useEffect, useState } from 'react';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { auth, googleProvider, isFirebaseEnabled } from '../firebase/config';
import { upsertUserProfile } from '../lib/members';
import { deactivateWebPush, hasWebPush } from '../lib/web-push';

// Renvoie { user, loading, signIn, signOut, enabled }.
// Si Firebase n'est pas configuré, `enabled` est false et les actions sont no-op.

export function useAuth() {
  const [user, setUser] = useState(null);
  // `loading` n'a de sens que si Firebase est actif. Sinon on initialise à false
  // pour éviter un setState inutile dans l'effet (que ESLint refuse).
  const [loading, setLoading] = useState(isFirebaseEnabled);

  useEffect(() => {
    if (!isFirebaseEnabled) return;
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      // Trace la présence de l'utilisateur côté Firestore (fire-and-forget).
      if (u) upsertUserProfile(u);
    });
  }, []);

  const handleSignIn = async () => {
    if (!isFirebaseEnabled) return;
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    if (!isFirebaseEnabled) return;
    const uid = auth.currentUser?.uid;
    if (hasWebPush(uid)) {
      let timeout;
      try {
        await Promise.race([
          deactivateWebPush(uid),
          new Promise(resolve => { timeout = setTimeout(resolve, 2000); }),
        ]);
      } catch {
        // Une panne de réseau ne doit pas bloquer la déconnexion.
      } finally {
        clearTimeout(timeout);
      }
    }
    await signOut(auth);
  };

  return {
    user,
    loading,
    signIn: handleSignIn,
    signOut: handleSignOut,
    enabled: isFirebaseEnabled,
  };
}
