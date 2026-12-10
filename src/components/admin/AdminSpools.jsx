// Gestion du stock de filament (bobines) — réservé au mode propriétaire.
// Permet d'ajouter, ajuster et supprimer des bobines, avec une alerte de stock bas.

import { useState } from 'react';
import { Boxes, Plus, Trash2, AlertTriangle } from 'lucide-react';
import { MATERIALS, DEFAULT_MATERIAL, materialName } from '../../constants/materials';
import { PRESET_COLORS } from '../../constants/colors';
import { isLow } from '../../lib/spools';

const swatchColors = PRESET_COLORS.filter(c => c.hex);

export default function AdminSpools({ spools = [], onAdd, onUpdate, onDelete }) {
  const [draft, setDraft] = useState({
    name: '', material: DEFAULT_MATERIAL, colorHex: '#1a1a1a', totalGrams: 1000,
  });
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const lowCount = spools.filter(isLow).length;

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
        <Boxes className="w-4 h-4 text-zinc-500" />
        <h3 className="text-sm font-mono tracking-wider text-zinc-700">STOCK FILAMENT</h3>
        {lowCount > 0 && (
          <span className="inline-flex items-center gap-1 text-[11px] font-mono px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
            <AlertTriangle className="w-3 h-3" /> {lowCount} bobine{lowCount > 1 ? 's' : ''} à recharger
          </span>
        )}
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-rose-700">{error}</p>}

      {/* Liste des bobines */}
      <div className="space-y-2 mb-4">
        {spools.length === 0 ? (
          <div className="text-sm text-zinc-400 italic">Aucune bobine enregistrée.</div>
        ) : (
          spools.map((s) => {
            const pct = s.totalGrams > 0 ? Math.max(0, Math.min(100, Math.round((s.remainingGrams / s.totalGrams) * 100))) : 0;
            const low = isLow(s);
            return (
              <div key={s.id} className="card p-3 flex flex-wrap items-center gap-3">
                <span
                  className="w-6 h-6 rounded-md ring-1 ring-zinc-300 shrink-0"
                  style={{ background: s.colorHex || '#d4d4d8' }}
                  title={s.colorHex}
                />
                <div className="min-w-[120px]">
                  <div className="text-sm font-medium text-zinc-900 leading-tight">{s.name}</div>
                  <div className="text-[11px] font-mono text-zinc-500">{materialName(s.material) || s.material}</div>
                </div>

                <div className="flex-1 min-w-[140px]">
                  <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                    <div
                      className={`h-full transition-all ${low ? 'bg-amber-500' : 'bg-emerald-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className={`mt-1 text-[11px] font-mono ${low ? 'text-amber-700' : 'text-zinc-500'}`}>
                    {Math.round(s.remainingGrams)} / {Math.round(s.totalGrams)} g · {pct}%
                    {low && ' · stock bas'}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    key={s.remainingGrams}
                    type="number"
                    min="0"
                    step="10"
                    defaultValue={Math.round(s.remainingGrams)}
                    onBlur={async ({ currentTarget: input }) => {
                      const remainingGrams = Math.max(0, parseInt(input.value, 10) || 0);
                      input.value = remainingGrams;
                      if (remainingGrams !== Math.round(s.remainingGrams) &&
                          !(await save(() => onUpdate(s.id, { remainingGrams })))) {
                        input.value = Math.round(s.remainingGrams);
                      }
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                    className="field text-center font-mono text-sm"
                    style={{ width: '84px' }}
                    title="Grammes restants"
                  />
                  <span className="text-[11px] text-zinc-400 font-mono">g</span>
                  <button
                    onClick={() => save(() => onDelete(s.id))}
                    className="btn-icon ml-1"
                    style={{ color: '#dc2626', borderColor: '#fecaca' }}
                    title="Supprimer la bobine"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Ajout d'une bobine */}
      <div className="card p-3">
        <div className="text-[10px] font-mono tracking-widest text-zinc-500 mb-2">AJOUTER UNE BOBINE</div>
        <p className="mb-3 text-xs text-stone-600">Même matériau et même couleur&nbsp;: le poids s’ajoute au stock existant.</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-mono text-zinc-400">NOM</span>
            <input
              className="field text-sm"
              placeholder="Ex: PLA noir Bambu"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              style={{ width: '160px' }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-mono text-zinc-400">MATÉRIAU</span>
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
            <span className="text-[10px] font-mono text-zinc-400">COULEUR</span>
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
            <span className="text-[10px] font-mono text-zinc-400">POIDS (g)</span>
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
            <Plus className="w-4 h-4" /> AJOUTER
          </button>
        </div>
      </div>
    </div>
  );
}
