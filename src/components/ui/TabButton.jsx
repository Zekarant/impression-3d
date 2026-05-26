import { cls } from '../../lib/utils';

export default function TabButton({ active, onClick, children, highlight, badge }) {
  return (
    <button
      onClick={onClick}
      className={cls(
        'relative flex items-center gap-2 px-4 sm:px-5 py-3 text-sm font-medium transition-colors -mb-px',
        active
          ? 'text-zinc-900'
          : 'text-zinc-500 hover:text-zinc-900',
      )}
    >
      {children}
      {badge !== undefined && badge > 0 && (
        <span
          className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-bold text-white"
          style={{ background: highlight ? '#dc2626' : 'var(--brand-solid)' }}
        >
          {badge}
        </span>
      )}
      {active && (
        <span
          className="absolute left-0 right-0 -bottom-px h-0.5"
          style={{ background: highlight
            ? 'linear-gradient(90deg, #f59e0b, #dc2626)'
            : 'linear-gradient(90deg, #6366f1, #a855f7)',
          }}
        />
      )}
    </button>
  );
}
