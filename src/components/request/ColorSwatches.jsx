// Affichage compact d'une ou plusieurs couleurs (monochrome ou multi).
import { Layers } from 'lucide-react';

export default function ColorSwatches({ req, size = 'sm' }) {
  const isMulti = req.colorType === 'multi' && Array.isArray(req.colors) && req.colors.length > 0;
  const monoColor = req.color && req.color.hex !== undefined ? req.color : null;

  const sw = size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  if (isMulti) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-zinc-600">
        <Layers className="w-3 h-3 text-zinc-400" />
        <span className="flex items-center -space-x-0.5">
          {req.colors.map((c, i) => (
            <span
              key={i}
              className={`${sw} rounded-sm ring-1 ring-zinc-300 inline-block`}
              style={{ background: c.hex || '#d4d4d8' }}
              title={c.name}
            />
          ))}
        </span>
        <span className="text-zinc-500">({req.colors.length})</span>
      </span>
    );
  }
  if (!monoColor) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-600">
      <span
        className={`${sw} rounded-sm ring-1 ring-zinc-300 inline-block`}
        style={{ background: monoColor.hex || 'repeating-linear-gradient(45deg, #fff, #fff 3px, #ddd 3px, #ddd 6px)' }}
      />
      {monoColor.name}
    </span>
  );
}
