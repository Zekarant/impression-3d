import { cls } from '../../lib/utils';

export default function AdminSection({ title, icon: Icon, count, emphasis, spinIcon, emptyMsg, children }) {
  const isEmpty = !children || (Array.isArray(children) && children.length === 0);
  return (
    <div className="mb-8">
      <div className="flex items-center gap-3 mb-3">
        <div
          className={cls(
            'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono tracking-wider font-semibold',
            emphasis
              ? 'text-white'
              : 'bg-zinc-900 text-zinc-100',
          )}
          style={emphasis ? {
            background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #a855f7 100%)',
          } : {}}
        >
          <Icon className={cls('w-4 h-4', spinIcon && 'spin-slow')} />
          {title.toUpperCase()}
          <span className="opacity-60">·</span>
          <span>{String(count).padStart(2, '0')}</span>
        </div>
        <div className="flex-1 border-t border-dashed border-zinc-200" />
      </div>
      {isEmpty ? (
        <div className="text-sm text-zinc-400 italic px-2">{emptyMsg}</div>
      ) : (
        <div className="space-y-2">{children}</div>
      )}
    </div>
  );
}
