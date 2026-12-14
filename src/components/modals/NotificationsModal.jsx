import { useEffect, useId, useRef } from 'react';
import { Bell, X } from 'lucide-react';
import { VIEW_LINKS } from '../../constants/views';
import { formatDateTime } from '../../lib/utils';

export default function NotificationsModal({ entries, onRead, onDiscussion, onClose }) {
  const titleId = useId();
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  const unread = entries.filter(entry => !entry.read);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 text-stone-900 shadow-xl backdrop:bg-stone-900/55 sm:p-6"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="flex items-center gap-2 text-xl font-bold">
          <Bell size={20} aria-hidden="true" /> Notifications
        </h2>
        <button type="button" className="btn-icon min-h-11 min-w-11" aria-label="Fermer les notifications" onClick={onClose} autoFocus>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {entries.length === 0 ? (
        <p className="mt-4 text-sm text-stone-600">Tes mises à jour apparaîtront ici.</p>
      ) : (
        <>
          {unread.length > 0 && (
            <button type="button" className="btn btn-ghost my-1 min-h-11" onClick={() => onRead(unread.map(entry => entry.key))}>
              Tout marquer comme lu
            </button>
          )}
          <ul className="mt-2 space-y-2">
            {entries.map(entry => (
              <li key={entry.key} className={entry.read
                ? 'rounded-xl border border-stone-200 p-3'
                : 'rounded-xl border border-violet-200 bg-violet-50 p-3'}>
                <p className="break-words text-sm font-semibold">{entry.title}</p>
                <p className="break-words text-sm text-stone-700">{entry.partName}</p>
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <p className="text-xs text-stone-600">
                    {!entry.read && <span className="font-semibold text-violet-800">Non lue{entry.date ? ' · ' : ''}</span>}
                    {entry.date && <time dateTime={new Date(entry.date).toISOString()}>{formatDateTime(entry.date)}</time>}
                  </p>
                  {entry.kind === 'message' ? (
                    <button type="button" className="btn btn-ghost min-h-11" onClick={() => {
                      onRead([entry.key]);
                      onClose();
                      onDiscussion(entry.requestId);
                    }}>Lire le message</button>
                  ) : (
                    <a href={VIEW_LINKS.mine} className="btn btn-ghost min-h-11" onClick={() => {
                      onRead([entry.key]);
                      onClose();
                    }}>Voir mes demandes</a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </dialog>
  );
}
