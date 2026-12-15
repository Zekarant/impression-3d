import { useState } from 'react';
import { storage } from '../../lib/storage';
import { CLOSED_REQUEST_STATUSES } from '../../lib/retention';
import { formatDate } from '../../lib/utils';
import ConfirmModal from '../modals/ConfirmModal';

const actionLabels = {
  details: 'Effacer les fichiers, la photo privée et les échanges',
  request: 'Supprimer la demande',
  review: 'Vérifier si la demande a encore une suite',
  unknown: 'Date de clôture à vérifier dans l’historique',
};

export default function AdminRetention({ requests }) {
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function checkDeadlines() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const now = Date.now();
      const candidates = requests.filter(request => request.retentionCleanup
        || CLOSED_REQUEST_STATUSES.includes(request.status) || ['pending', 'quoted'].includes(request.status));
      const rows = [];
      for (const request of candidates) {
        const decision = await storage.loadRetentionDecision(request, now);
        if (decision && (decision.dueAt === null || decision.dueAt <= now)) rows.push({ id: request.id, ...decision });
      }
      setResults(rows.sort((a, b) => Number(Boolean(b.retry)) - Number(Boolean(a.retry)) || (a.dueAt ?? 0) - (b.dueAt ?? 0)));
    } catch (reason) {
      console.warn('Lecture des échéances impossible', reason);
      setError('Impossible de vérifier les échéances. Réessaie.');
    } finally {
      setBusy(false);
    }
  }

  async function cleanup() {
    setBusy(true);
    setError('');
    try {
      await storage.cleanupExpiredRequest(confirm.id, confirm.action);
      setResults(current => current.filter(row => row.id !== confirm.id));
      setMessage(confirm.action === 'details' ? 'Fichiers, photo privée et échanges effacés.' : 'Demande supprimée.');
    } catch (reason) {
      console.warn('Nettoyage de la demande incomplet', reason);
      setError('Le nettoyage n’a pas abouti. Vérifie les échéances et réessaie si la demande est toujours concernée.');
    } finally {
      setConfirm(null);
      setBusy(false);
    }
  }

  return (
    <section className="card my-5 space-y-3 p-4" aria-labelledby="retention-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="retention-title" className="font-semibold">Conservation des données</h3>
          <p className="text-sm text-stone-600">Vérifie les demandes arrivées à échéance et confirme le nettoyage au cas par cas.</p>
        </div>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={checkDeadlines}>
          Vérifier les échéances
        </button>
      </div>
      {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {busy && !confirm && <p role="status" className="text-sm text-stone-600">Vérification en cours…</p>}
      {results?.length === 0 && !busy && <p className="text-sm text-stone-600">Aucune demande à traiter.</p>}
      {results?.length > 0 && (
        <ul className="divide-y divide-stone-200 border-t border-stone-200">
          {results.map(row => {
            const request = requests.find(item => item.id === row.id);
            if (!request) return null;
            const actionable = row.action === 'details' || row.action === 'request';
            return (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="text-sm font-semibold">{request.partName} · {request.firstName} {request.lastName}</p>
                  <p className="text-sm text-stone-600">
                    {request.retentionCleanup ? 'Nettoyage à reprendre' : actionLabels[row.action]}
                    {row.dueAt && !request.retentionCleanup
                      ? ` · Échéance ${formatDate(row.dueAt, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                  </p>
                </div>
                {actionable && (
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setConfirm(row)}>
                    {request.retentionCleanup ? 'Reprendre' : row.action === 'details' ? 'Effacer les détails' : 'Supprimer'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {confirm && (
        <ConfirmModal title={confirm.action === 'details' ? 'Effacer les détails de cette demande ?' : 'Supprimer cette demande ?'}
          message={confirm.action === 'details'
            ? 'Le fichier, le lien, la photo privée et la discussion sont effacés. Le résumé et le reçu éventuel restent dans l’historique.'
            : 'La demande disparaîtra de l’historique et des statistiques. Télécharge d’abord tout justificatif que tu dois conserver. Vérifie séparément les photos publiées dans la galerie.'}
          danger busy={busy} onConfirm={cleanup} onClose={() => setConfirm(null)} />
      )}
    </section>
  );
}
