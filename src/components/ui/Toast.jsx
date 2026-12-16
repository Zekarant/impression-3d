import { CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { cls } from '../../lib/utils';

const TYPES = {
  success: { className: 'bg-zinc-900', icon: CheckCircle2 },
  error:   { className: 'bg-rose-700', icon: AlertCircle },
  info:    { className: 'bg-[var(--brand-solid)]', icon: Info },
};

export default function Toast({ toast }) {
  if (!toast) return null;
  const { msg, type = 'success' } = toast;
  const { className, icon: Icon } = TYPES[type] || TYPES.success;

  return (
    <div className="toast-position fixed left-1/2 z-50 -translate-x-1/2 toast-enter" role="status">
      <div className={cls('flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg shadow-zinc-900/15', className)}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {msg}
      </div>
    </div>
  );
}
