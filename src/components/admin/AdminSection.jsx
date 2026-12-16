import { Children } from 'react';
import { cls } from '../../lib/utils';

// Bloc de l'administration : titre, compteur et liste de cartes.
// `emptyMsg` remplace la liste quand elle est vide ; `emptyAction` peut proposer une suite.
export default function AdminSection({ title, icon: Icon, count, emphasis, spinIcon, emptyMsg, emptyAction, children }) {
  const isEmpty = Children.toArray(children).length === 0;
  return (
    <section className="mb-8">
      <h2 className="mb-3 flex items-center gap-2 text-[17px] font-semibold text-zinc-900">
        {Icon && <Icon size={18} aria-hidden="true" className={cls(emphasis ? 'text-[var(--brand-solid)]' : 'text-zinc-500', spinIcon && count > 0 && 'spin-slow')} />}
        {title}
        <span className={cls(
          'rounded-full px-2 text-xs font-semibold leading-5 tabular-nums',
          emphasis ? 'bg-[var(--brand-solid)] text-white' : 'bg-zinc-100 text-zinc-600',
        )}>{count}</span>
      </h2>
      {isEmpty ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-dashed border-zinc-300 px-4 py-3 text-sm text-zinc-600">
          {emptyMsg}
          {emptyAction}
        </p>
      ) : (
        <div className="space-y-2">{children}</div>
      )}
    </section>
  );
}
