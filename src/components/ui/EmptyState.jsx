import { Printer } from 'lucide-react';

export default function EmptyState({ icon: Icon = Printer, title, desc }) {
  return (
    <div className="rounded-2xl border border-dashed border-zinc-300 bg-white/50 p-12 text-center">
      <div className="w-14 h-14 rounded-2xl bg-zinc-100 flex items-center justify-center mx-auto mb-4">
        <Icon className="w-7 h-7 text-zinc-400" />
      </div>
      <div className="text-lg font-semibold text-zinc-900 mb-1">{title}</div>
      <div className="text-sm text-zinc-500 max-w-sm mx-auto">{desc}</div>
    </div>
  );
}
