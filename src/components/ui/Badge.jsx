import { cls } from '../../lib/utils';

const BADGE_TONES = {
  neutral: 'bg-zinc-100 text-zinc-700',
  brand: 'bg-violet-100 text-violet-800',
  amber: 'bg-amber-100 text-amber-900',
  green: 'bg-emerald-50 text-emerald-800',
  red: 'bg-rose-50 text-rose-800',
};

// Petite étiquette arrondie : quantité, matière, urgence, paiement…
export default function Badge({ tone = 'neutral', icon: Icon, mono, className, children, ...props }) {
  return (
    <span className={cls(
      'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium',
      mono && 'font-mono',
      BADGE_TONES[tone], className,
    )} {...props}>
      {Icon && <Icon size={12} aria-hidden="true" className="shrink-0" />}
      {children}
    </span>
  );
}
