import { useEffect, useId, useRef, useState } from 'react';
import { House, Plus, User, ListOrdered, Ellipsis, Euro, Images, LayoutDashboard, ShieldCheck } from 'lucide-react';
import { VIEW_LINKS } from '../../constants/views';
import { cls } from '../../lib/utils';

// Barre d'onglets fixée en bas d'écran, affichée seulement sous 768 px.
// Les vues secondaires passent dans « Plus », un panneau de liens qui s'ouvre au-dessus.
const primary = [
  { view: 'home', label: 'Accueil', icon: House },
  { view: 'new', label: 'Nouvelle demande', icon: Plus },
  { view: 'mine', label: 'Mes demandes', icon: User },
  { view: 'queue', label: 'File d’attente', icon: ListOrdered },
];

function CountBadge({ count, className }) {
  if (!(count > 0)) return null;
  return (
    <span className={cls(
      'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-700 px-1 text-[10px] font-bold tabular-nums text-white',
      className,
    )}>
      {count > 9 ? '9+' : count}
    </span>
  );
}

export default function MobileTabBar({ tab, isAdmin, pendingCount = 0 }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const panelId = useId();

  const secondary = [
    { view: 'pricing', label: 'Tarifs', icon: Euro },
    { view: 'gallery', label: 'Galerie', icon: Images },
    isAdmin && { view: 'admin', label: 'Admin', icon: LayoutDashboard, badge: pendingCount },
    { view: 'privacy', label: 'Confidentialité', icon: ShieldCheck },
  ].filter(Boolean);
  const moreActive = secondary.some(item => item.view === tab);
  const moreBadge = isAdmin ? pendingCount : 0;

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onHash = () => setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', onHash);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('hashchange', onHash);
    };
  }, [open]);

  const moreLabel = moreBadge > 0
    ? `Plus (${moreBadge} demande${moreBadge > 1 ? 's' : ''} à valider)` : 'Plus';

  return (
    <nav ref={rootRef} className="mobile-tabbar" aria-label="Navigation principale">
      <ul className="grid grid-cols-5">
        {primary.map(({ view, label, icon: Icon }) => (
          <li key={view}>
            <a href={VIEW_LINKS[view]} aria-current={tab === view ? 'page' : undefined} className="mobile-tab">
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </a>
          </li>
        ))}
        <li className="relative">
          <button ref={buttonRef} type="button" className="mobile-tab w-full"
            data-active={moreActive ? '' : undefined}
            aria-label={moreLabel} aria-expanded={open} aria-controls={panelId}
            onClick={() => setOpen(value => !value)}>
            <span className="relative">
              <Ellipsis className="h-5 w-5 shrink-0" aria-hidden="true" />
              <CountBadge count={moreBadge} className="absolute -right-3 -top-2 ring-2 ring-white" />
            </span>
            <span aria-hidden="true">Plus</span>
          </button>
          <ul id={panelId} hidden={!open} className="mobile-more-panel fade-in">
            {secondary.map(({ view, label, icon: Icon, badge }) => (
              <li key={view}>
                <a href={VIEW_LINKS[view]} aria-current={tab === view ? 'page' : undefined}
                  className="menu-item mobile-more-link" onClick={() => setOpen(false)}>
                  <Icon size={18} aria-hidden="true" className="shrink-0" />
                  {label}
                  <CountBadge count={badge} className="ml-auto" />
                </a>
              </li>
            ))}
          </ul>
        </li>
      </ul>
    </nav>
  );
}
