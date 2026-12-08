import { useState } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import Modal from '../ui/Modal';
import { materialName } from '../../constants/materials';
import { buildUsageRows } from '../../lib/spools';

// Ouverte quand le propriétaire termine une impression : il indique quelle
// bobine a servi et combien de grammes, pour décompter le stock.
// La plupart des demandes arrivent avec un simple lien (donc sans estimation) :
// le poids est alors à saisir, en lisant le slicer ou l'écran de l'imprimante.
// Tout est optionnel : on peut terminer sans décompter.
export default function CompleteModal({ request, spools, onConfirm, onSkip, onClose }) {
  const [rows, setRows] = useState(() => buildUsageRows(request, spools));

  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const spoolById = (id) => spools.find((s) => s.id === id);
  const hasUsage = rows.some((r) => r.spoolId && Number(r.grams) > 0);

  return (
    <Modal onClose={onClose} size="lg">
      <div className="flex items-center gap-2 text-[11px] font-mono tracking-[0.2em] text-zinc-500 mb-2">
        <CheckCircle2 className="w-3.5 h-3.5" /> IMPRESSION TERMINÉE
      </div>
      <h3 className="text-2xl font-bold text-zinc-900 mb-1">{request.partName}</h3>
      <p className="text-sm text-zinc-500 mb-4">
        Quelle bobine a servi, et combien de grammes ? Le stock est mis à jour pour toi.
        Tu trouveras le poids dans ton slicer ou sur l'écran de l'imprimante.
      </p>

      <div className="space-y-3">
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
                <select
                  className="field text-sm flex-1 min-w-[180px]"
                  value={r.spoolId}
                  onChange={(e) => setRow(i, { spoolId: e.target.value })}
                >
                  <option value="">— Ne pas décompter —</option>
                  {spools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({materialName(s.material) || s.material}) · {Math.round(s.remainingGrams)} g
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  step="1"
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
      </div>

      <div className="flex flex-wrap gap-2 mt-6 justify-end">
        <button onClick={onClose} className="btn btn-secondary">ANNULER</button>
        <button onClick={onSkip} className="btn btn-secondary">TERMINER SANS DÉCOMPTER</button>
        <button onClick={() => onConfirm(rows)} disabled={!hasUsage} className="btn btn-primary">
          TERMINER ET DÉCOMPTER
        </button>
      </div>
    </Modal>
  );
}
