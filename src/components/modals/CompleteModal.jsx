import { useId, useState } from 'react';
import { CheckCircle2, AlertTriangle, Camera } from 'lucide-react';
import Modal from '../ui/Modal';
import { materialName } from '../../constants/materials';
import { buildUsageRows, usageBySpool } from '../../lib/spools';
import { prepareCompletionPhoto } from '../../lib/completion-photo';

// Ouverte quand le propriétaire termine une impression : il indique quelle
// bobine a servi et combien de grammes, pour décompter le stock.
// La plupart des demandes arrivent avec un simple lien (donc sans estimation) :
// le poids est alors à saisir, en lisant le slicer ou l'écran de l'imprimante.
// Tout est optionnel : on peut terminer sans décompter.
export default function CompleteModal({ request, spools, onConfirm, onClose, failed = false, canAttachPhoto = false }) {
  const titleId = useId();
  const [rows, setRows] = useState(() => {
    const suggested = buildUsageRows(request, spools, { fromQuote: !failed });
    return failed ? suggested.map(row => ({ ...row, grams: '' })) : suggested;
  });
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState('');
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const showUsage = failed || spools.length > 0;
  const busy = saving || preparingPhoto;

  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const spoolById = (id) => spools.find((s) => s.id === id);
  const hasUsage = rows.some((r) => r.spoolId && Number(r.grams) > 0);
  const wanted = usageBySpool(rows);
  const quoteRows = rows.some(row => row.source === 'quote');

  const choosePhoto = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    setPhotoError('');
    setPreparingPhoto(true);
    try {
      setPhoto(await prepareCompletionPhoto(file));
    } catch (error) {
      setPhotoError(error.message);
    } finally {
      setPreparingPhoto(false);
    }
  };

  const save = async (rowsToRecord) => {
    if (busy) return;
    setSaving(true);
    try {
      await onConfirm(rowsToRecord, photo || null);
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
      {showUsage && <p className="text-sm text-zinc-500 mb-4">
        {failed
          ? 'Indique le filament consommé pendant cette tentative. La pièce retourne en file avec son devis.'
          : quoteRows
            ? 'Les poids viennent du devis. Vérifie les bobines et corrige les grammes avant de décompter.'
            : "Indique les bobines utilisées et leur consommation. Tu trouveras le poids dans ton slicer ou sur l’écran de l’imprimante."}
      </p>}

      <form onSubmit={(event) => {
        event.preventDefault();
        if (!showUsage) save(null);
        else if (failed || hasUsage) save(rows);
      }}>
      {showUsage && <fieldset className="space-y-3" disabled={saving}>
        {rows.map((r, i) => {
          const spool = spoolById(r.spoolId);
          const over = spool && wanted.get(spool.id) > spool.remainingGrams;
          const requestedMaterial = materialName(r.material) || r.material;
          return (
            <div key={i} className="rounded-xl border border-zinc-200 p-3">
              <div className="flex items-center gap-2 mb-2 text-sm font-medium text-zinc-800">
                <span
                  className="w-4 h-4 rounded ring-1 ring-zinc-300 shrink-0"
                  style={{ background: r.hex || '#e4e4e7' }}
                />
                {!r.source && (rows.length > 1 ? `Couleur ${i + 1} · ` : 'Couleur demandée : ')}{r.label}
                {requestedMaterial && <span className="text-xs font-normal text-zinc-500">· {requestedMaterial}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {spools.length > 0 && <select
                  className="field text-sm flex-1 min-w-[180px]"
                  value={r.spoolId}
                  aria-label={`Bobine ${i + 1}, ${r.label}`}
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
                  step="any"
                  aria-label={`Grammes consommés ${i + 1}, ${r.label}`}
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
                  Total pour cette bobine supérieur au stock restant ({Math.round(spool.remainingGrams)} g). La bobine sera mise à 0.
                </div>
              )}
            </div>
          );
        })}
      </fieldset>}

      {canAttachPhoto && !failed && (
        <fieldset className="mt-4 space-y-2 rounded-xl border border-stone-200 p-3" disabled={busy}>
          <legend className="px-1 text-sm font-semibold">Photo de la pièce (facultative)</legend>
          <p className="text-sm text-stone-700">Visible dans « Mes demandes » par le demandeur.</p>
          {photo && <img src={photo} alt="Aperçu de la photo à envoyer"
            className="max-h-48 max-w-full rounded-lg object-contain" />}
          <div className="flex flex-wrap gap-2">
            <label className="btn btn-secondary min-h-11 cursor-pointer has-[:focus-visible]:outline-2">
              <Camera size={17} aria-hidden="true" />
              {photo ? 'Changer la photo' : 'Ajouter une photo'}
              <input type="file" accept="image/*" className="sr-only" onChange={choosePhoto} />
            </label>
            {photo && <button type="button" className="btn btn-ghost" onClick={() => { setPhoto(''); setPhotoError(''); }}>
              Retirer la photo
            </button>}
          </div>
          {preparingPhoto && <p role="status" className="text-sm text-stone-600">Préparation de la photo…</p>}
          {photoError && <p role="alert" className="text-sm text-rose-700">{photoError}</p>}
        </fieldset>
      )}

      <div className="flex flex-wrap gap-2 mt-6 justify-end">
        <button type="button" onClick={onClose} disabled={saving} className="btn btn-secondary">Annuler</button>
        {!failed && showUsage && <button type="button" onClick={() => save(null)} disabled={busy} className="btn btn-secondary">Terminer sans décompter</button>}
        <button type="submit" disabled={busy || (showUsage && !failed && !hasUsage)} className="btn btn-primary">
          {saving ? 'Enregistrement…' : failed ? 'Remettre en file' : showUsage ? 'Terminer et décompter' : 'Marquer la pièce prête'}
        </button>
      </div>
      </form>
    </Modal>
  );
}
