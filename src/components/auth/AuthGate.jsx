// Garde d'authentification pour les sections qui exigent une connexion Google.
//
// Comportement :
//  - Si Firebase n'est PAS configuré (mode local) → affiche children sans gate.
//    On ne casse pas le dev local : pas de Firebase = pas de barrière.
//  - Si Firebase est configuré mais user non connecté → CTA "Connecte-toi".
//  - Si user connecté → affiche children.

import { LogIn, Lock } from 'lucide-react';

export default function AuthGate({ auth, title, desc, children }) {
  if (!auth.enabled) return children;
  if (auth.loading) {
    return (
      <div className="card p-8 text-center text-zinc-500 text-sm">
        Chargement…
      </div>
    );
  }
  if (auth.user) return children;

  return (
    <div className="card p-8 sm:p-10 text-center max-w-xl mx-auto">
      <div className="w-14 h-14 rounded-2xl bg-[var(--brand-solid)] mx-auto flex items-center justify-center mb-5">
        <Lock className="w-6 h-6 text-white" aria-hidden="true" />
      </div>
      <h3 className="text-2xl font-semibold tracking-tight text-zinc-900 mb-2">
        {title || 'Connexion requise'}
      </h3>
      <p className="text-sm text-zinc-500 mb-6 max-w-md mx-auto">
        {desc || 'Connecte-toi avec ton compte Google pour continuer. Cela permet d\'associer tes demandes à ton profil.'}
      </p>
      <button onClick={auth.signIn} className="btn btn-primary mx-auto">
        <LogIn className="w-4 h-4" aria-hidden="true" />
        Se connecter avec Google
      </button>
      <div className="text-xs text-zinc-500 mt-5">
        Sécurisé · Firebase Auth
      </div>
    </div>
  );
}
