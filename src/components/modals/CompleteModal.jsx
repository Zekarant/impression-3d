import { useId, useState } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import Modal from '../ui/Modal';
import { materialName } from '../../constants/materials';
import { buildUsageRows } from '../../lib/spools';

// Ouverte quand le propriétaire termine une impression : il indique quelle
// bobine a servi et combien de grammes, pour décompter le stock.
// La plupart des demandes arrivent avec un simple lien (donc sans estimation) :
// le poids est alors à saisir, en lisant le slicer ou l'écran de l'imprimante.
// Tout est optionnel : on peut terminer sans décompter.
export default function CompleteModal({ request, spools, onConfirm, onSkip, onClose, failed = false }) {
  const titleId = useId();
  const [rows, setRows] = useState(() => {
    const suggested = buildUsageRows(request, spools);
    return failed ? suggested.map(row => ({ ...row, grams: '' })) : suggested;
  });
  const [saving, setSaving] = useState(false);

  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const spoolById = (id) => spools.find((s) => s.id === id);
  const hasUsage = rows.some((r) => r.spoolId && Number(r.grams) > 0);

  const save = async (rowsToRecord) => {
    if (saving) return;
    setSaving(true);
    try {
      if (rowsToRecord) await onConfirm(rowsToRecord);
      else await onSkip();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={saving ? undefined : onClose} size="lg" labelledBy={titleId}>
      <div id={titleId} className="flex items-center gap-2 text-[11px] font-mono tracking-[0.2em] text-zinc-500 mb-2">
        {failed ? <><AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" /> Impression échouée</>
          : <><CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Impression terminée</>}
      </div>
      <h3 className="text-2xl font-bold text-zinc-900 mb-1">{request.partName}</h3>
      <p className="text-sm text-zinc-500 mb-4">
        {failed
          ? 'Indique le filament consommé pendant cette tentative. La pièce retourne en file avec son devis.'
          : "Indique les bobines utilisées et leur consommation. Tu trouveras le poids dans ton slicer ou sur l’écran de l’imprimante."}
      </p>

      <form onSubmit={(event) => {
        event.preventDefault();
        if (failed || hasUsage) save(rows);
      }}>
      <fieldset className="space-y-3" disabled={saving}>
        {rows.map((r, i) => {
          const spool = spoolById(r.spoolId);
          const over = spool && Number(r.grams) > spool.remainingGrams;
          return (
            <div key={i} className="rounded-xl border border-zinc-200 p-3">
              <div className="flex items-center gap-2 mb-2 text-sm font-medium text-zinc-800">
                <span
                  className="w-4 h-4 rounded ring-1 ring-zinc-300 shrink-0"
                  style={{ background: r.hex || '#e4e4e7' }}
                />
                {rows.length > 1 ? `Couleur ${i + 1} · ` : 'Couleur demandée : '}{r.label}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {spools.length > 0 && <select
                  className="field text-sm flex-1 min-w-[180px]"
                  value={r.spoolId}
                  aria-label={`Bobine, couleur ${i + 1}`}
                  onChange={(e) => setRow(i, { spoolId: e.target.value })}
                >
                  <option value="">{failed ? 'Noter sans bobine' : '— Ne pas décompter —'}</option>
                  {spools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({materialName(s.material) || s.material}) · {Math.round(s.remainingGrams)} g
                    </option>
                  ))}
                </select>}
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  aria-label={`Grammes consommés, couleur ${i + 1}`}
                  className="field text-sm font-mono text-center"
                  style={{ width: '96px' }}
                  placeholder="grammes"
                  value={r.grams}
                  onChange={(e) => setRow(i, { grams: e.target.value })}
                />
                <span className="text-[11px] text-zinc-400 font-mono">g</span>
              </div>
              {over && (
                <div className="mt-2 flex items-center gap-1.5 text-xs text-amber-700">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Plus que le stock restant ({Math.round(spool.remainingGrams)} g) : la bobine sera mise à 0.
                </div>
              )}
            </div>
          );
        })}
      </fieldset>

      <div className="flex flex-wrap gap-2 mt-6 justify-end">
        <button type="button" onClick={onClose} disabled={saving} className="btn btn-secondary">Annuler</button>
        {!failed && <button type="button" onClick={() => save(null)} disabled={saving} className="btn btn-secondary">Terminer sans décompter</button>}
        <button type="submit" disabled={saving || (!failed && !hasUsage)} className="btn btn-primary">
          {saving ? 'Enregistrement…' : failed ? 'Remettre en file' : 'Terminer et décompter'}
        </button>
      </div>
      </form>
    </Modal>
  );
}
