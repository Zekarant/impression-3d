export default function SectionHeader({ eyebrow, title, desc }) {
  return (
    <div className="mb-6">
      {eyebrow && (
        <div className="text-xs font-mono tracking-[0.2em] uppercase brand-text font-semibold mb-2">
          {eyebrow}
        </div>
      )}
      <h2 className="text-3xl font-bold text-zinc-900 leading-tight">{title}</h2>
      {desc && <p className="text-sm text-zinc-500 mt-2 max-w-2xl">{desc}</p>}
    </div>
  );
}
