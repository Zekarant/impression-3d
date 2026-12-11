import { Plus, X } from 'lucide-react';
import { MATERIALS, materialName } from '../../constants/materials';
import { MAX_QUOTE_FILAMENTS, newQuoteFilament } from '../../lib/quote-filaments';

export default function QuoteFilaments({ rows, onChange, material, remaining, disabled }) {
  const update = (index, key, value) => onChange(rows.map((row, i) => i === index ? { ...row, [key]: value } : row));
  const weight = Math.abs(remaining).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  return (
    <fieldset disabled={disabled} className="my-4 space-y-3 rounded-xl border border-violet-200 p-3 sm:p-4">
      <legend className="px-1 text-sm font-semibold">Détail par filament</legend>
      {rows.length > 0 && <p className="text-sm text-zinc-600">Indique le poids de chaque couleur pour toutes les pièces. Le tarif suit le matériau choisi.</p>}
      {rows.map((row, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,.8fr)]">
            <label className="col-span-2 flex min-w-0 flex-col gap-1 text-xs sm:col-span-1">
              <span className="flex items-center gap-1.5">
                {row.hex && <span aria-hidden="true" className="size-3 rounded-full ring-1 ring-zinc-300" style={{ backgroundColor: row.hex }} />}
                Couleur {index + 1}
              </span>
              <input className="field text-sm" maxLength={60} value={row.label} placeholder={`Filament ${index + 1}`}
                onChange={event => update(index, 'label', event.target.value)} />
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-xs">
              <span>Matériau <span className="sr-only">du filament {index + 1}</span></span>
              <select className="field text-sm" value={row.material} onChange={event => update(index, 'material', event.target.value)}>
                {!Object.hasOwn(MATERIALS, row.material) && <option value={row.material}>{materialName(row.material) || row.material.toUpperCase()}</option>}
                {Object.entries(MATERIALS).map(([key, { name }]) => <option key={key} value={key}>{name}</option>)}
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-xs">
              <span>Poids (g) <span className="sr-only">du filament {index + 1}</span></span>
              <input type="number" min="0" step="any" inputMode="decimal" placeholder="0" className="field text-sm"
                value={row.grams} onChange={event => update(index, 'grams', event.target.value)} />
            </label>
          </div>
          <button type="button" className="btn btn-secondary min-h-11 px-2" aria-label={`Retirer le filament ${index + 1}`}
            onClick={() => onChange(rows.filter((_, i) => i !== index))}><X size={16} aria-hidden="true" /></button>
        </div>
      ))}
      {remaining < -0.000001 && <p role="alert" className="text-sm text-rose-700">Les filaments dépassent le poids total de {weight} g.</p>}
      {rows.some(row => Number(row.grams) > 0) && remaining > 0.000001 &&
        <p className="text-sm text-zinc-600">{weight} g restants au tarif du matériau de la demande.</p>}
      {rows.length < MAX_QUOTE_FILAMENTS && <button type="button" className="btn btn-secondary"
        onClick={() => onChange([...rows, newQuoteFilament(material)])}>
        <Plus size={16} aria-hidden="true" /> Ajouter un filament
      </button>}
    </fieldset>
  );
}
