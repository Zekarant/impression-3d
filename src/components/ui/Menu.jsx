import { useEffect, useId, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';

// Menu « ⋯ » pour les actions secondaires d'une ligne.
// `items` : [{ label, icon, onClick, danger, disabled }]. Se ferme au clic
// extérieur, à Échap (le focus revient sur le bouton) et après un choix.
export default function Menu({ items, label = 'Plus d’actions' }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const menuId = useId();
  const visible = items.filter(Boolean);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    rootRef.current?.querySelector('[role="menuitem"]:not(:disabled)')?.focus();
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  if (!visible.length) return null;

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const entries = [...rootRef.current.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    const index = entries.indexOf(document.activeElement);
    const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
    entries[(next + entries.length) % entries.length]?.focus();
  };

  return (
    <div ref={rootRef} className="relative" onKeyDown={open ? onKeyDown : undefined}>
      <button ref={buttonRef} type="button" className="btn-icon" aria-label={label} title={label}
        aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(value => !value)}>
        <Ellipsis size={18} aria-hidden="true" />
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={label} className="menu-panel fade-in">
          {visible.map(({ label: itemLabel, icon: Icon, onClick, danger, disabled }) => (
            <button key={itemLabel} type="button" role="menuitem" className="menu-item"
              data-danger={danger ? '' : undefined} disabled={disabled}
              onClick={() => { setOpen(false); onClick(); }}>
              {Icon && <Icon size={16} aria-hidden="true" className="shrink-0" />}
              {itemLabel}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
