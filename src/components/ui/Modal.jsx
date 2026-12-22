import { useEffect, useRef, useState } from 'react';

export default function Modal({ onClose, children, size = 'md', labelledBy }) {
  const panelRef = useRef(null);
  // Lu au premier rendu, avant qu'un champ `autoFocus` ne prenne le focus.
  const [opener] = useState(() => document.activeElement);

  // Le focus entre dans la fenêtre à l'ouverture et revient au bouton d'origine à la fermeture.
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel.contains(document.activeElement)) panel.focus();
    return () => opener?.focus?.();
  }, [opener]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const maxW = size === 'lg' ? 'max-w-2xl' : size === 'sm' ? 'max-w-sm' : 'max-w-md';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 fade-in"
      style={{ background: 'rgb(28 23 38 / 50%)', backdropFilter: 'blur(2px)' }}
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`bg-white border border-zinc-200 rounded-2xl p-6 w-full max-h-full overflow-y-auto shadow-2xl shadow-zinc-900/20 focus:outline-none ${maxW}`}
      >
        {children}
      </div>
    </div>
  );
}
