import { useEffect, useId, useState } from 'react';
import { Send } from 'lucide-react';
import { MAX_MESSAGE_LENGTH, storage } from '../../lib/storage';
import { formatDateTime } from '../../lib/utils';
import Modal from '../ui/Modal';

export default function RequestDiscussionModal({ request, role, onClose }) {
  const titleId = useId();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(false);

  useEffect(() => storage.subscribeMessages(request.id, (next) => {
    setMessages(next);
    setLoading(false);
  }, () => {
    setLoading(false);
    setLoadError(true);
  }), [request.id]);

  const send = async (event) => {
    event.preventDefault();
    if (sending || loadError || !text.trim()) return;
    setSending(true);
    setSendError(false);
    try {
      await storage.sendMessage(request.id, role, text);
      setText('');
    } catch (error) {
      console.error('Échec de l’envoi du message privé :', error);
      setSendError(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal onClose={onClose} size="lg" labelledBy={titleId}>
      <header className="mb-4">
        <h2 id={titleId} className="atelier-display text-2xl font-semibold">Discussion privée</h2>
        <p className="text-sm text-stone-600">{request.partName}</p>
      </header>

      {loading && <p role="status" className="text-sm text-stone-600">Chargement des messages…</p>}
      {loadError && <p role="alert" className="text-sm text-rose-700">Impossible de charger la discussion. Ferme-la et réessaie.</p>}
      {!loading && !loadError && messages.length === 0 && (
        <p className="text-sm text-stone-600">Aucun message pour cette demande.</p>
      )}
      {messages.length > 0 && (
        <ol className="space-y-2" aria-label="Messages">
          {messages.map(message => (
            <li key={message.id} className={`rounded-lg border border-stone-200 p-3 ${message.role === role ? 'bg-[var(--brand-soft)]' : 'bg-stone-50'}`}>
              <div className="flex flex-wrap justify-between gap-1 text-xs text-stone-600">
                <span className="font-semibold">{message.role === 'owner' ? 'Propriétaire' : 'Demandeur'}</span>
                <span>{message.sentAt ? formatDateTime(message.sentAt) : 'Envoi en cours…'}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-900">{message.text}</p>
            </li>
          ))}
        </ol>
      )}

      <form className="mt-4 border-t border-stone-200 pt-4" onSubmit={send}>
        <label className="block text-sm font-medium">
          {role === 'owner' && messages.length === 0 ? 'Ta question' : 'Ton message'}
          <textarea className="field mt-1.5" rows={3} maxLength={MAX_MESSAGE_LENGTH}
            value={text} onChange={(e) => setText(e.target.value)} disabled={sending || loadError} autoFocus />
        </label>
        {sendError && <p role="alert" className="mt-1 text-sm text-rose-700">Le message n’a pas été envoyé. Réessaie.</p>}
        <div className="flex flex-wrap justify-end gap-2 mt-3">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Fermer</button>
          <button type="submit" className="btn btn-primary" disabled={loading || loadError || sending || !text.trim()}>
            <Send size={16} aria-hidden="true" /> {sending ? 'Envoi…' : 'Envoyer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
