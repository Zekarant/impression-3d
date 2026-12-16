import { useEffect, useId, useState } from 'react';
import { auth } from '../../firebase/config';
import { canRetryDelivery, notificationEvents } from '../../lib/notification-delivery';
import { storage } from '../../lib/storage';
import { formatDateTime } from '../../lib/utils';
import { notifyRequestEvent } from '../../lib/webhook';
import Modal from '../ui/Modal';

const channelLabel = { email: 'E-mail', push: 'Push' };
const statusLabel = {
  sending: 'Résultat en attente',
  failed: 'Échec de l’envoi',
  unconfigured: 'Canal non configuré',
  no_recipient: 'Destinataire indisponible',
  no_device: 'Aucun appareil disponible',
};
const retryError = {
  retry_obsolete: 'Cette tentative a changé ou la demande a avancé.',
  delivery_in_progress: 'Un envoi est déjà en cours.',
  journal_unavailable: 'Le suivi est indisponible. Réessaie plus tard.',
  mail_not_configured: 'Le canal n’est pas configuré.',
  no_device: 'Aucun appareil disponible pour le push.',
  no_email: 'Destinataire indisponible.',
  mail_failed: 'Échec de l’envoi par e-mail.',
  push_failed: 'Échec de l’envoi par push.',
};

export default function NotificationDeliveryModal({ request, onClose }) {
  const titleId = useId();
  const [entries, setEntries] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(null);
  const [feedback, setFeedback] = useState('');
  useEffect(() => storage.subscribeNotificationDelivery(request.id, setEntries, () => setLoadError(true)), [request.id]);

  const retry = async (entry) => {
    setBusy(entry.id);
    setFeedback('');
    try {
      const token = await auth.currentUser?.getIdToken();
      const result = token && await notifyRequestEvent(token, request.id, entry.event, {
        channel: entry.channel, attemptId: entry.attemptId,
      });
      if (result?.delivery?.[entry.channel] === 'sent') {
        setFeedback(result.journalError ? 'Relance transmise. Son résultat n’a pas pu être enregistré.' : 'Relance transmise.');
      } else {
        setFeedback(retryError[result?.error] ?? 'Résultat de la relance indisponible.');
      }
    } catch {
      setFeedback('Résultat de la relance indisponible.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal onClose={onClose} size="lg" labelledBy={titleId}>
      <header className="mb-4">
        <h2 id={titleId} className="atelier-display text-2xl font-semibold">Notifications</h2>
        <p className="text-sm text-stone-600">{request.partName}</p>
      </header>
      {loadError ? (
        <p role="alert" className="text-sm text-rose-700">Impossible de charger le suivi des envois.</p>
      ) : entries === null ? (
        <p role="status" className="text-sm text-stone-600">Chargement des envois…</p>
      ) : entries.length === 0 ? (
        <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-600">Aucun envoi enregistré pour cette demande.</p>
      ) : (
        <ul className="space-y-2" aria-label="Dernier envoi par événement et par canal">
          {entries.map(entry => (
            <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 p-3">
              <div>
                <p className="text-sm font-semibold text-stone-900">
                  {notificationEvents[entry.event].label} · {channelLabel[entry.channel]}
                </p>
                <p className={entry.status === 'failed' ? 'text-sm text-rose-700' : 'text-sm text-stone-700'}>
                  {entry.status === 'sent'
                    ? (entry.channel === 'email' ? 'Accepté par Gmail' : 'Accepté par le service push')
                    : statusLabel[entry.status]}
                </p>
                <time dateTime={new Date(entry.attemptedAt).toISOString()} className="text-xs text-stone-600">
                  {formatDateTime(entry.attemptedAt)}
                </time>
              </div>
              {canRetryDelivery(request, entry) && (
                <button type="button" className="btn btn-secondary min-h-11" disabled={busy !== null}
                  aria-label={`Réessayer · ${notificationEvents[entry.event].label} · ${channelLabel[entry.channel]}`}
                  onClick={() => retry(entry)}>
                  {busy === entry.id ? 'Envoi…' : 'Réessayer'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {feedback && <p role="status" className="mt-4 text-sm text-stone-700">{feedback}</p>}
      <div className="mt-5 flex justify-end">
        <button type="button" className="btn btn-secondary" onClick={onClose} autoFocus>Fermer</button>
      </div>
    </Modal>
  );
}
