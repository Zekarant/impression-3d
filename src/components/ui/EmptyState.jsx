import { Printer } from 'lucide-react';

// `children` : action proposée sous le texte (lien ou bouton).
export default function EmptyState({ icon: Icon = Printer, title, desc, children }) {
  return (
    <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-12 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--brand-soft)]">
        <Icon className="h-6 w-6 text-[var(--brand-solid)]" aria-hidden="true" />
      </div>
      <div className="mb-1 text-lg font-semibold text-zinc-900">{title}</div>
      <div className="mx-auto max-w-sm text-sm text-zinc-600">{desc}</div>
      {children && <div className="mt-5 flex justify-center">{children}</div>}
    </div>
  );
}
