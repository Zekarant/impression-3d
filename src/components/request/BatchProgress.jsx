import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { batchQuantity, printedQuantity } from '../../lib/batch-progress';

export default function BatchProgress({ request, onUpdate }) {
  const fieldId = useId();
  const total = batchQuantity(request);
  const finished = ['completed', 'picked_up'].includes(request.status);
  const printed = finished ? total : printedQuantity(request);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  if (total === 1 || (!finished && request.status !== 'printing' && !(request.status === 'accepted' && printed > 0))) {
    return null;
  }

  const save = async (quantity) => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await onUpdate(request, quantity);
      setEditing(false);
    } catch (problem) {
      setError(!problem.code || problem.code === 'request-changed' ? problem.message
        : 'Le compteur n’a pas pu être enregistré. Réessaie.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 space-y-2 rounded-xl border border-zinc-200 bg-[var(--atelier-paper)] p-3">
      <p className="text-sm font-semibold tabular-nums text-violet-950" aria-live="polite">
        {printed} sur {total} exemplaires imprimés
      </p>
      <progress className="block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-violet-100 [&::-moz-progress-bar]:bg-[var(--brand-solid)] [&::-webkit-progress-bar]:bg-violet-100 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-[var(--brand-solid)]"aria-label="Exemplaires imprimés" value={printed} max={total} />
      {onUpdate && (
        <>
          {!editing ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-secondary min-h-11" disabled={saving || printed >= total}
                onClick={() => save(printed + 1)}>
                <Plus size={16} aria-hidden="true" /> {saving ? 'Enregistrement…' : '1 exemplaire imprimé'}
              </button>
              <button type="button" className="btn btn-ghost min-h-11" disabled={saving} onClick={() => setEditing(true)}>
                Ajuster le total
              </button>
            </div>
          ) : (
            <form key={printed} onSubmit={(event) => {
              event.preventDefault();
              const quantity = new FormData(event.currentTarget).get('printedQuantity');
              save(Number(quantity));
            }}>
              <label htmlFor={fieldId} className="mb-1 block text-sm text-stone-700">Exemplaires imprimés</label>
              <div className="flex flex-wrap gap-2">
                <input id={fieldId} name="printedQuantity" className="field w-24" type="number" inputMode="numeric"
                  min="0" max={total} step="1" defaultValue={printed} required disabled={saving} autoFocus />
                <button type="submit" className="btn btn-secondary min-h-11" disabled={saving}>
                  {saving ? 'Enregistrement…' : 'Enregistrer'}
                </button>
                <button type="button" className="btn btn-ghost min-h-11" disabled={saving} onClick={() => setEditing(false)}>Annuler</button>
              </div>
            </form>
          )}
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        </>
      )}
    </div>
  );
}
