import { CheckCircle2, AlertCircle, Info } from 'lucide-react';

const TYPES = {
  success: { bg: '#18181b', icon: CheckCircle2 },
  error:   { bg: '#dc2626', icon: AlertCircle },
  info:    { bg: '#6366f1', icon: Info },
};

export default function Toast({ toast }) {
  if (!toast) return null;
  const { msg, type = 'success' } = toast;
  const { bg, icon: Icon } = TYPES[type] || TYPES.success;

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 toast-enter">
      <div
        className="px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2.5 text-white"
        style={{ background: bg, boxShadow: '0 10px 30px rgba(0,0,0,0.2)' }}
      >
        <Icon className="w-4 h-4 shrink-0" />
        {msg}
      </div>
    </div>
  );
}
