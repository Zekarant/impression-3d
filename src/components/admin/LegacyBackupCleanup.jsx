// Réglages : suppression de l'ancien document `queue/main` (format d'avant la
// migration), qui contient encore l'ancien PIN en clair. Affiché seulement
// s'il existe et que la migration est terminée.

import { useEffect, useState } from 'react';
import { ShieldAlert, Trash2 } from 'lucide-react';
import { storage } from '../../lib/storage';

export default function LegacyBackupCleanup() {
  const [state, setState] = useState('checking'); // checking | present | absent | deleting | deleted | error

  useEffect(() => {
    let active = true;
    storage.hasLegacyBackup().then(present => { if (active) setState(present ? 'present' : 'absent'); },
      error => {
        console.warn('Vérification de l’ancienne sauvegarde impossible :', error);
        if (active) setState('absent');
      });
    return () => { active = false; };
  }, []);

  if (state === 'checking' || state === 'absent') return null;

  const remove = async () => {
    if (!window.confirm('Supprimer définitivement l’ancienne sauvegarde queue/main ? Elle ne pourra pas être récupérée.')) return;
    setState('deleting');
    try {
      await storage.deleteLegacyBackup();
      setState('deleted');
    } catch (error) {
      console.error('Suppression de l’ancienne sauvegarde impossible :', error);
      setState('error');
    }
  };

  return (
    <section className="card mb-5 border-amber-300 bg-amber-50 p-4" aria-labelledby="legacy-backup-title">
      {state === 'deleted' ? (
        <p role="status" className="text-sm text-emerald-800">Ancienne sauvegarde supprimée.</p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 id="legacy-backup-title" className="flex items-center gap-2 font-semibold text-amber-900">
              <ShieldAlert size={16} aria-hidden="true" /> Ancienne sauvegarde à supprimer
            </h3>
            <p className="text-sm text-amber-900">
              Le document <code>queue/main</code> date d’avant la migration et contient l’ancien PIN en clair.
              Tes données ont déjà été copiées dans les collections actuelles.
            </p>
            {state === 'error' && <p role="alert" className="mt-1 text-sm text-rose-700">La suppression a échoué. Réessaie.</p>}
          </div>
          <button type="button" className="btn btn-secondary" disabled={state === 'deleting'} onClick={remove}>
            <Trash2 size={16} aria-hidden="true" /> {state === 'deleting' ? 'Suppression…' : 'Supprimer'}
          </button>
        </div>
      )}
    </section>
  );
}
