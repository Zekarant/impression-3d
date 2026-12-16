import { useEffect, useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { STATUSES } from '../../constants/statuses';
import { storage } from '../../lib/storage';
import Modal from '../ui/Modal';

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'medium' });
const statusLabel = status => STATUSES[status]?.shortLabel ?? status ?? 'Statut inconnu';

export default function StatusAuditModal({ request, onClose }) {
  const titleId = useId();
  const [history, setHistory] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => storage.subscribeStatusHistory(request.id, setHistory, () => setError(true)), [request.id]);

  return (
    <Modal onClose={onClose} size="lg" labelledBy={titleId}>
      <header className="mb-4">
        <h2 id={titleId} className="atelier-display text-2xl font-semibold">Journal d’audit</h2>
        <p className="text-sm text-stone-600">{request.partName}</p>
      </header>
      {error ? (
        <p role="alert" className="text-sm text-rose-700">Impossible de charger le journal. Ferme-le et réessaie.</p>
      ) : history === null ? (
        <p role="status" className="text-sm text-stone-600">Chargement de l’historique…</p>
      ) : history.length === 0 ? (
        <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-600">Aucun changement de statut enregistré.</p>
      ) : (
        <ol className="space-y-2" aria-label="Changements de statut, du plus récent au plus ancien">
          {history.map(entry => (
            <li key={entry.id} className="rounded-xl border border-stone-200 p-3">
              <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-violet-950">
                <span>{statusLabel(entry.from)}</span>
                <ArrowRight size={15} aria-hidden="true" />
                <span className="sr-only">vers</span>
                <span>{statusLabel(entry.to)}</span>
              </p>
              <div className="mt-1 flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-stone-600">
                <span className="[overflow-wrap:anywhere]">
                  {entry.actorRole === 'local-admin' ? 'Propriétaire (mode local)' : (
                    <>{entry.actorRole === 'admin' ? 'Propriétaire' : 'Demandeur'} · {entry.actorEmail ?? entry.actorUid}</>
                  )}
                </span>
                {entry.changedAt !== null ? (
                  <time dateTime={new Date(entry.changedAt).toISOString()}>{dateFormat.format(entry.changedAt)}</time>
                ) : <span>Horodatage en cours…</span>}
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-5 flex justify-end">
        <button type="button" className="btn btn-secondary" onClick={onClose} autoFocus>Fermer</button>
      </div>
    </Modal>
  );
}
