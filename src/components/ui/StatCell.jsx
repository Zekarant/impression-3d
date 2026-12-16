import { cls } from '../../lib/utils';

// Chiffre clé de l'administration. `accent` le met en avant (actions en attente).
export default function StatCell({ label, value, accent }) {
  return (
    <div className={cls(
      'rounded-xl border px-4 py-3',
      accent ? 'border-transparent bg-[var(--brand-solid)] text-white' : 'border-zinc-200 bg-white text-zinc-900',
    )}>
      <div className={cls('text-[13px]', accent ? 'text-white/85' : 'text-zinc-600')}>{label}</div>
      <div className="mt-0.5 text-3xl font-semibold leading-tight tracking-tight tabular-nums">{value}</div>
    </div>
  );
}
