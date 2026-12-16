import { officialQuote } from '../../lib/quote-order';
import { useId, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { MAX_REQUEST_FILE_BYTES, MAX_REQUEST_QUANTITY, needsNewQuote, requestChanges } from '../../lib/request-edits';
import { safeModelLink } from '../../lib/model-links';
import ColorPicker from '../forms/ColorPicker';
import Modal from '../ui/Modal';

export default function EditRequestModal({ request, stockColors, onSave, onClose }) {
  const titleId = useId();
  const [draft, setDraft] = useState(() => ({
    file: request.file ?? null,
    link: request.link ?? '',
    quantity: request.quantity ?? 1,
    color: request.color ?? null,
    colorType: request.colorType ?? 'mono',
    colors: request.colors ?? [],
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const changes = requestChanges(request, draft);
  const hasChanges = Object.keys(changes).length > 0;
  const repricing = needsNewQuote(changes);
  const hasQuote = request.status === 'quoted' || Boolean(officialQuote(request));
  const willLeaveQueue = request.status === 'accepted' && repricing;

  const update = (key, value) => setDraft(current => ({ ...current, [key]: value }));

  const chooseFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_REQUEST_FILE_BYTES) {
      setError('Le fichier dépasse 10 Mo. Choisis un fichier plus léger ou indique un lien.');
      return;
    }
    setError('');
    update('file', file);
  };

  const save = async (event) => {
    event.preventDefault();
    if (saving || !hasChanges) return;
    const link = safeModelLink(changes.link);
    if (changes.link && !link) {
      setError('Indique un lien complet commençant par https:// ou http://.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(request, link ? { ...changes, link } : changes);
    } catch (error) {
      setError(error.code === 'request-changed' ? error.message : 'Impossible d’enregistrer la demande. Réessaie.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={saving ? undefined : onClose} size="lg" labelledBy={titleId}>
      <h2 id={titleId} className="atelier-display text-2xl font-semibold">Modifier la demande</h2>
      <p className="mb-4 text-sm text-stone-600">{request.partName}</p>
      <form className="space-y-4" onSubmit={save}>
        <fieldset className="grid gap-4" disabled={saving}>
          <label className="block text-sm font-medium">
            Quantité
            <input autoFocus type="number" min="1" max={MAX_REQUEST_QUANTITY} step="1" required
              className="field mt-1 max-w-36" value={draft.quantity}
              onChange={(e) => update('quantity', e.target.value === '' ? '' : Number(e.target.value))} />
          </label>

          <div className="space-y-2">
            <label className="block text-sm font-medium">
              Lien vers le modèle (facultatif)
              <input className="field mt-1" inputMode="url" maxLength={2000}
                value={draft.link} onChange={(e) => update('link', e.target.value)} />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="btn btn-secondary cursor-pointer has-[:focus-visible]:outline-2">
                <Upload size={16} aria-hidden="true" />
                {draft.file ? 'Remplacer le fichier' : 'Joindre un fichier'}
                <input type="file" accept=".stl,.3mf,.obj,.gcode,.gco,.g,.zip" className="sr-only"
                  aria-label="Choisir le fichier du modèle" onChange={chooseFile} />
              </label>
              {draft.file && (
                <button type="button" className="atelier-link text-sm" onClick={() => update('file', null)}>
                  <X size={15} aria-hidden="true" /> Retirer {draft.file.name || 'le fichier'}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">Couleurs</p>
            <ColorPicker mode={draft.colorType} mono={draft.color} multi={draft.colors}
              availableColors={stockColors ? stockColors[request.material] ?? [] : null}
              onChangeMode={value => update('colorType', value)}
              onChangeMono={value => update('color', value)}
              onChangeMulti={value => update('colors', value)} />
          </div>
        </fieldset>

        {hasChanges && (hasQuote || willLeaveQueue) && (
          <p role="status" className="rounded-lg bg-[var(--brand-soft)] p-3 text-sm text-stone-800">
            {repricing
              ? 'La demande reviendra en attente de validation pour établir un nouveau devis.'
              : 'Le devis actuel est conservé.'}
          </p>
        )}
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>Annuler</button>
          <button type="submit" className="btn btn-primary" disabled={saving || !hasChanges}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
