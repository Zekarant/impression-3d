import { useEffect, useState } from 'react';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { auth, googleProvider, isFirebaseEnabled } from '../firebase/config';
import { upsertUserProfile } from '../lib/members';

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
