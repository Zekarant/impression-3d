import { cls } from '../../lib/utils';

export default function TabButton({ active, href, children, highlight, badge }) {
  return (
    <a
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cls(
        'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors',
        active
          ? 'bg-[var(--brand-soft)] text-[var(--brand-solid)]'
          : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
      )}
    >
      {children}
      {badge !== undefined && badge > 0 && (
        <span className={cls(
          'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums text-white',
          highlight ? 'bg-rose-700' : 'bg-[var(--brand-solid)]',
        )}>
          {badge}
        </span>
      )}
    </a>
  );
}
