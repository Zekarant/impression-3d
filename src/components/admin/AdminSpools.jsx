// Gestion du stock de filament (bobines) — réservé au mode propriétaire.
// Permet d'ajouter, ajuster et supprimer des bobines, avec une alerte de stock bas.

import { useMemo, useState } from 'react';
import { Boxes, Plus, Trash2, AlertTriangle } from 'lucide-react';
import { MATERIALS, DEFAULT_MATERIAL, materialName } from '../../constants/materials';
import { PRESET_COLORS } from '../../constants/colors';
import { buildStockForecast, formatStockGrams, isLow } from '../../lib/spools';

const swatchColors = PRESET_COLORS.filter(c => c.hex);

export default function AdminSpools({ spools = [], requests, onAdd, onUpdate, onDelete }) {
  const [draft, setDraft] = useState({
    name: '', material: DEFAULT_MATERIAL, colorHex: '#1a1a1a', totalGrams: 1000,
  });
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const lowCount = spools.filter(isLow).length;
  const forecast = useMemo(() => buildStockForecast(spools, requests), [spools, requests]);

  const save = async (change) => {
    setError('');
    try {
      await change();
      return true;
    } catch (error) {
      console.error('Échec de la mise à jour des bobines :', error);
      setError('Impossible de mettre le stock à jour. Réessaie.');
      return false;
    }
  };

  const handleAdd = async () => {
    setAdding(true);
    if (await save(() => onAdd({ ...draft, name: draft.name.trim() || materialName(draft.material) }))) {
      setDraft({ name: '', material: DEFAULT_MATERIAL, colorHex: '#1a1a1a', totalGrams: 1000 });
    }
    setAdding(false);
  };

  return (
    <div className="mt-8 border-t border-zinc-200 pt-6">
      <div className="flex items-center gap-2 mb-4">
        <Boxes className="w-4 h-4 text-zinc-500" aria-hidden="true" />
        <h3 className="text-sm font-medium text-zinc-700">Stock de filament</h3>
        {lowCount > 0 && (
          <span className="inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
            <AlertTriangle className="w-3 h-3" aria-hidden="true" /> {lowCount} bobine{lowCount > 1 ? 's' : ''} à recharger
          </span>
        )}
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-rose-700">{error}</p>}
      {spools.length > 0 && (
        <p className="mb-3 text-sm text-stone-600">Les grammes prévus couvrent les devis envoyés et les impressions en file ou en cours.</p>
      )}
      {(forecast.unassigned > 0 || forecast.withoutWeight > 0) && (
        <ul className="mb-3 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {forecast.unassigned > 0 && <li>{formatStockGrams(forecast.unassigned)} prévus sans bobine identifiée.</li>}
          {forecast.withoutWeight > 0 && (
            <li>{forecast.withoutWeight === 1 ? '1 demande sans poids estimé.' : `${forecast.withoutWeight} demandes sans poids estimé.`}</li>
          )}
        </ul>
      )}

      {/* Liste des bobines */}
      <div className="space-y-2 mb-4">
        {spools.length === 0 ? (
          <div className="text-sm text-zinc-400 italic">Aucune bobine enregistrée.</div>
        ) : (
          spools.map((s) => {
            const pct = s.totalGrams > 0 ? Math.max(0, Math.min(100, Math.round((s.remainingGrams / s.totalGrams) * 100))) : 0;
            const low = isLow(s);
            const { onHand, planned, available, shortage } = forecast.bySpool.get(s.id);
            return (
              <div key={s.id} className="card p-3 flex flex-wrap items-center gap-3">
                <span
                  className="w-6 h-6 rounded-md ring-1 ring-zinc-300 shrink-0"
                  style={{ background: s.colorHex || '#d4d4d8' }}
                  title={s.colorHex}
                />
                <div className="min-w-[120px]">
                  <div className="text-sm font-medium text-zinc-900 leading-tight">{s.name}</div>
                  <div className="text-xs text-zinc-500">{materialName(s.material) || s.material}</div>
                </div>

                <div className="flex-1 min-w-[140px]">
                  <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                    <div
                      className={`h-full transition-all ${low ? 'bg-amber-500' : 'bg-emerald-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className={`mt-1 text-xs tabular-nums ${low ? 'text-amber-700' : 'text-zinc-500'}`}>
                    {pct} % du poids initial
                    {low && ' · stock bas'}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    key={s.remainingGrams}
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    defaultValue={s.remainingGrams}
                    onBlur={async ({ currentTarget: input }) => {
                      const remainingGrams = Number.isFinite(input.valueAsNumber) ? Math.max(0, input.valueAsNumber) : s.remainingGrams;
                      input.value = remainingGrams;
                      if (remainingGrams !== s.remainingGrams &&
                          !(await save(() => onUpdate(s.id, { remainingGrams })))) {
                        input.value = s.remainingGrams;
                      }
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                    className="field text-center font-mono text-sm"
                    style={{ width: '84px' }}
                    aria-label={`Stock physique en grammes · ${s.name}`}
                  />
                  <span className="text-[11px] text-zinc-400 font-mono">g</span>
                  <button
                    onClick={() => save(() => onDelete(s.id))}
                    className="btn-icon ml-1 text-rose-700 border-rose-200 hover:text-rose-800 hover:border-rose-300"
                    title="Supprimer la bobine"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <dl className="grid w-full grid-cols-3 gap-2 border-t border-stone-100 pt-2 text-sm tabular-nums">
                  <div>
                    <dt className="text-xs text-stone-600">Stock physique</dt>
                    <dd className="font-semibold">{formatStockGrams(onHand)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-stone-600">Prévus</dt>
                    <dd className="font-semibold">{formatStockGrams(planned)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-stone-600">Disponibles</dt>
                    <dd className={shortage > 0 ? 'font-semibold text-amber-800' : 'font-semibold text-violet-800'}>
                      {formatStockGrams(available)}
                    </dd>
                  </div>
                </dl>
                {shortage > 0 && (
                  <p className="flex items-center gap-1.5 text-sm font-medium text-amber-800">
                    <AlertTriangle size={15} aria-hidden="true" /> Manque prévu de {formatStockGrams(shortage)}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Ajout d'une bobine */}
      <div className="card p-3">
        <div className="text-sm font-medium text-zinc-700 mb-2">Ajouter une bobine</div>
        <p className="mb-3 text-xs text-stone-600">Même matériau et même couleur&nbsp;: le poids s’ajoute au stock existant.</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-600">Nom</span>
            <input
              className="field text-sm"
              placeholder="Ex: PLA noir Bambu"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              style={{ width: '160px' }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-600">Matériau</span>
            <select
              className="field text-sm"
              value={draft.material}
              onChange={(e) => setDraft({ ...draft, material: e.target.value })}
            >
              {Object.entries(MATERIALS).map(([k, m]) => (
                <option key={k} value={k}>{m.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-600">Couleur</span>
            <div className="flex items-start gap-1.5">
              <input
                type="color"
                value={draft.colorHex}
                onChange={(e) => setDraft({ ...draft, colorHex: e.target.value })}
                className="w-9 h-9 rounded-md border border-zinc-200 cursor-pointer p-0.5 bg-white shrink-0"
                title="Couleur personnalisée"
              />
              <div className="flex flex-wrap gap-1 max-w-[220px]">
                {swatchColors.map((c) => {
                  const selected = c.hex.toLowerCase() === (draft.colorHex || '').toLowerCase();
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setDraft({ ...draft, colorHex: c.hex })}
                      className={`w-5 h-5 rounded ring-1 ${selected ? 'ring-2 ring-violet-600' : 'ring-zinc-300'}`}
                      style={{ background: c.hex }}
                      title={c.name}
                    />
                  );
                })}
              </div>
            </div>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-600">Poids (g)</span>
            <input
              type="number"
              min="1"
              step="100"
              value={draft.totalGrams}
              onChange={(e) => setDraft({ ...draft, totalGrams: Math.max(0, parseInt(e.target.value, 10) || 0) })}
              className="field text-sm font-mono"
              style={{ width: '90px' }}
            />
          </label>
          <button onClick={handleAdd} disabled={adding || draft.totalGrams <= 0} className="btn btn-primary">
            <Plus className="w-4 h-4" aria-hidden="true" /> Ajouter
          </button>
        </div>
      </div>
    </div>
  );
}
