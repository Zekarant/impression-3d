export default function StatCell({ label, value, accent }) {
  return (
    <div
      className={`rounded-xl px-4 py-3 border transition ${
        accent
          ? 'border-transparent text-white'
          : 'border-zinc-200 bg-white text-zinc-900'
      }`}
      style={accent ? {
        background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #a855f7 100%)',
        boxShadow: '0 4px 14px rgba(124, 58, 237, 0.25)',
      } : {}}
    >
      <div className={`text-[10px] font-mono tracking-[0.2em] uppercase mb-1 ${accent ? 'opacity-80' : 'text-zinc-500'}`}>
        {label}
      </div>
      <div className="text-2xl font-bold leading-none font-mono">
        {String(value).padStart(2, '0')}
      </div>
    </div>
  );
}
