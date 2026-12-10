const COLORS = {
  green: { bg: '#059669', shadow: 'rgba(5, 150, 105, 0.25)' },
  red:   { bg: '#dc2626', shadow: 'rgba(220, 38, 38, 0.25)' },
  blue:  { bg: '#4f46e5', shadow: 'rgba(79, 70, 229, 0.25)' },
};

export default function AdminActions({ primary = [], secondary = [] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {primary.map((a, i) => {
        const Icon = a.icon;
        const c = COLORS[a.color] || COLORS.green;
        return (
          <button
            key={i}
            disabled={a.disabled}
            onClick={a.onClick}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-[11px] tracking-wider text-white transition enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
            style={{ background: c.bg, boxShadow: `0 4px 12px ${c.shadow}` }}
          >
            <Icon className="w-3.5 h-3.5" />
            {a.label}
          </button>
        );
      })}
      {secondary.map((a, i) => {
        const Icon = a.icon;
        return (
          <button key={i} onClick={a.onClick} className="btn-icon" title={a.label}>
            <Icon className="w-3.5 h-3.5" />
          </button>
        );
      })}
    </div>
  );
}
