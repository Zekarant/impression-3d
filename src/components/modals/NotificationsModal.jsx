import { useEffect, useId, useRef } from 'react';
import {
  Bell, CheckCheck, ChevronRight, CircleCheck, CircleX, FileText, MessageCircle, PackageCheck, Printer, X,
} from 'lucide-react';
import { VIEW_LINKS } from '../../constants/views';
import { cls, formatDateTime } from '../../lib/utils';

// Une icône et une couleur par type d'événement, pour reconnaître la notification d'un coup d'œil.
const KINDS = {
  quoted: { icon: FileText, tone: 'bg-amber-100 text-amber-800' },
  printing: { icon: Printer, tone: 'bg-violet-100 text-violet-800' },
  completed: { icon: PackageCheck, tone: 'bg-emerald-100 text-emerald-800' },
  rejected: { icon: CircleX, tone: 'bg-rose-100 text-rose-800' },
  picked_up: { icon: CircleCheck, tone: 'bg-stone-100 text-stone-700' },
  message: { icon: MessageCircle, tone: 'bg-sky-100 text-sky-800' },
};
const FALLBACK = { icon: Bell, tone: 'bg-stone-100 text-stone-700' };

function NotificationRow({ entry, onOpen }) {
  const { icon: Icon, tone } = KINDS[entry.kind] ?? FALLBACK;
  const action = entry.kind === 'message' ? 'Lire le message' : 'Voir mes demandes';
  const content = (
    <>
      <span className={cls('flex size-10 flex-none items-center justify-center rounded-full', tone)}>
        <Icon size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cls('block break-words text-sm', entry.read ? 'font-medium text-stone-700' : 'font-semibold text-stone-900')}>
          {entry.title}
        </span>
        <span className="mt-0.5 flex min-w-0 items-baseline gap-1.5 text-sm text-stone-600">
          <span className="truncate">{entry.partName}</span>
          {entry.date && (
            <>
              <span aria-hidden="true" className="text-stone-400">·</span>
              <time className="flex-none text-xs text-stone-500" dateTime={new Date(entry.date).toISOString()}>
                {formatDateTime(entry.date)}
              </time>
            </>
          )}
        </span>
        <span className="sr-only">{entry.read ? '' : 'Non lue. '}{action}</span>
      </span>
      {!entry.read && <span className="size-2 flex-none rounded-full bg-[var(--brand-solid)]" aria-hidden="true" />}
      <ChevronRight size={18} className="flex-none text-stone-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </>
  );
  const className = cls(
    'group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors',
    entry.read ? 'hover:bg-stone-50' : 'bg-[var(--brand-soft)]/60 hover:bg-[var(--brand-soft)]',
  );
  return entry.kind === 'message'
    ? <button type="button" className={className} onClick={onOpen}>{content}</button>
    : <a href={VIEW_LINKS.mine} className={className} onClick={onOpen}>{content}</a>;
}

export default function NotificationsModal({ entries, onRead, onDiscussion, onClose }) {
  const titleId = useId();
  const dialog = useRef(null);
  const heading = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    // Le focus va sur le titre : le lecteur d'écran l'annonce, sans anneau sur le bouton Fermer.
    heading.current?.focus();
    return () => element.close();
  }, []);

  const unread = entries.filter(entry => !entry.read);
  const open = entry => {
    onRead([entry.key]);
    onClose();
    if (entry.kind === 'message') onDiscussion(entry.requestId);
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="fixed inset-0 m-auto flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white p-0 text-stone-900 shadow-xl backdrop:bg-stone-900/55 [&:not([open])]:hidden"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="flex items-start gap-3 border-b border-stone-100 px-4 pb-3 pt-4 sm:px-5">
        <span className="flex size-10 flex-none items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-solid)]">
          <Bell size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="atelier-display text-lg font-semibold leading-tight outline-none">
            Notifications
          </h2>
          <p className="text-sm text-stone-500">
            {unread.length === 0 ? 'Tout est lu' : `${unread.length} non lue${unread.length > 1 ? 's' : ''}`}
          </p>
        </div>
        <button type="button" className="btn-icon min-h-11 min-w-11 border-transparent" aria-label="Fermer les notifications" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      {entries.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-stone-100 text-stone-500">
            <Bell size={22} aria-hidden="true" />
          </span>
          <p className="font-medium">Aucune notification</p>
          <p className="text-sm text-stone-600">Tes mises à jour apparaîtront ici.</p>
        </div>
      ) : (
        <>
          <ul className="flex-1 space-y-1 overflow-y-auto p-2 sm:p-3">
            {entries.map(entry => (
              <li key={entry.key}><NotificationRow entry={entry} onOpen={() => open(entry)} /></li>
            ))}
          </ul>
          {unread.length > 0 && (
            <footer className="flex justify-end border-t border-stone-100 px-3 py-2">
              <button type="button" className="btn btn-ghost btn-sm min-h-11" onClick={() => onRead(unread.map(entry => entry.key))}>
                <CheckCheck size={16} aria-hidden="true" /> Tout marquer comme lu
              </button>
            </footer>
          )}
        </>
      )}
    </dialog>
  );
}
