import { useEffect } from 'react';

export default function Modal({ onClose, children, size = 'md', labelledBy }) {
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
      style={{ background: 'rgba(24, 24, 27, 0.55)', backdropFilter: 'blur(4px)' }}
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        role={labelledBy ? 'dialog' : undefined}
        aria-modal={labelledBy ? true : undefined}
        aria-labelledby={labelledBy}
        className={`bg-white border border-zinc-200 rounded-2xl p-6 w-full max-h-full overflow-y-auto ${maxW}`}
        style={{ boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }}
      >
        {children}
      </div>
    </div>
  );
}
