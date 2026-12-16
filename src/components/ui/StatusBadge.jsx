import { STATUSES, STATUS_TONES } from '../../constants/statuses';
import { cls } from '../../lib/utils';

// Pastille de statut : un point de couleur et le libellé, sans icône pour rester lisible.
export default function StatusBadge({ status, size = 'sm' }) {
  const s = STATUSES[status];
  if (!s) return null;
  const tone = STATUS_TONES[s.tone];
  const isPrinting = status === 'printing';

  return (
    <span className={cls(
      'inline-flex items-center gap-1.5 rounded-full font-medium',
      tone.bg, tone.text,
      size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
    )}>
      <span aria-hidden="true" className={cls('h-1.5 w-1.5 shrink-0 rounded-full', tone.dot, isPrinting && 'animate-pulse')} />
      {s.label}
    </span>
  );
}
