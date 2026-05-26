import { STATUSES, STATUS_TONES } from '../../constants/statuses';
import { cls } from '../../lib/utils';

export default function StatusBadge({ status, size = 'sm' }) {
  const s = STATUSES[status];
  if (!s) return null;
  const tone = STATUS_TONES[s.tone];
  const Icon = s.icon;
  const isPrinting = status === 'printing';

  const sizing = size === 'xs'
    ? 'px-2 py-0.5 text-[10px] gap-1'
    : 'px-2.5 py-1 text-xs gap-1.5';

  return (
    <span className={cls(
      'inline-flex items-center font-medium rounded-full border',
      tone.bg, tone.border, tone.text, sizing,
    )}>
      <Icon className={cls(size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5', isPrinting && 'spin-slow')} />
      {s.label}
    </span>
  );
}
