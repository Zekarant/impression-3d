// Affichée sur `#admin` quand l'accès propriétaire n'est pas (encore) ouvert :
// session en cours de restauration, visiteur non connecté, compte sans droits,
// ou mode local verrouillé par PIN.

import { KeyRound, Lock, LogIn } from 'lucide-react';
import { VIEW_LINKS } from '../../constants/views';

function GateCard({ title, children }) {
  return (
    <div className="card mx-auto max-w-xl p-8 text-center sm:p-10">
      <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--brand-solid)]">
        <Lock className="h-6 w-6 text-white" aria-hidden="true" />
      </div>
      <h2 className="mb-2 text-2xl font-bold text-zinc-900">{title}</h2>
      {children}
    </div>
  );
}

export default function AdminGate({ auth, canAdmin, whitelistEnabled, onLocalUnlock }) {
  if (auth.enabled && (auth.loading || canAdmin)) {
    return <p role="status" className="card p-8 text-center font-mono text-sm text-zinc-400">CHARGEMENT…</p>;
  }

  if (!auth.enabled) {
    return (
      <GateCard title="Administration verrouillée">
        <p className="mb-6 text-sm text-zinc-500">Saisis ton code propriétaire pour ouvrir l’administration sur cet onglet.</p>
        <button type="button" className="btn btn-primary mx-auto" onClick={onLocalUnlock}>
          <KeyRound className="h-4 w-4" aria-hidden="true" /> Saisir le code
        </button>
      </GateCard>
    );
  }

  if (!auth.user) {
    return (
      <GateCard title="Réservé au propriétaire">
        <p className="mb-6 text-sm text-zinc-500">Connecte-toi avec le compte Google propriétaire pour ouvrir l’administration.</p>
        <button type="button" className="btn btn-primary mx-auto" onClick={auth.signIn}>
          <LogIn className="h-4 w-4" aria-hidden="true" /> Se connecter avec Google
        </button>
      </GateCard>
    );
  }

  return (
    <GateCard title="Accès refusé">
      <p className="mb-6 text-sm text-zinc-500">
        {whitelistEnabled
          ? `Le compte ${auth.user.email} n’a pas les droits propriétaire.`
          : 'Aucun e-mail propriétaire n’est configuré (VITE_ADMIN_EMAILS).'}
      </p>
      <a className="atelier-link" href={VIEW_LINKS.home}>Revenir à l’accueil</a>
    </GateCard>
  );
}
