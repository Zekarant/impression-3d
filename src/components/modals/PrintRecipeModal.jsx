import { useEffect, useId, useState } from 'react';
import { MAX_PRINT_PROFILE_LENGTH, MAX_PRINT_SETTINGS_LENGTH, recipeFilament } from '../../lib/print-recipe';
import { storage } from '../../lib/storage';
import Field from '../ui/Field';
import Modal from '../ui/Modal';

export default function PrintRecipeModal({ request, onClose }) {
  const fieldId = useId();
  const [loaded, setLoaded] = useState(null);
  const [draft, setDraft] = useState({ profile: '', settings: '' });
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const { id, ownerUid, repeatOf } = request;

  useEffect(() => {
    let active = true;
    storage.loadPrintRecipe({ id, ownerUid, repeatOf }).then(result => {
      if (!active) return;
      const source = result.own ?? result.previous;
      setDraft({ profile: source?.profile ?? '', settings: source?.settings ?? '' });
      setLoaded(result);
    }, () => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [id, ownerUid, repeatOf]);

  const change = (field, value) => {
    setSaved(false);
    setDraft(current => ({ ...current, [field]: value }));
  };

  const save = async (event) => {
    event.preventDefault();
    if (saving || !loaded) return;
    setSaving(true);
    setSaveError('');
    setSaved(false);
    try {
      const own = await storage.savePrintRecipe(request.id, draft, loaded.own?.revision ?? 0);
      setLoaded(current => ({ ...current, own }));
      setDraft({ profile: own.profile, settings: own.settings });
      setSaved(true);
    } catch (problem) {
      setSaveError(problem.code ? 'La fiche n’a pas pu être enregistrée. Réessaie.' : problem.message);
    } finally {
      setSaving(false);
    }
  };

  const filament = recipeFilament(request, loaded?.own);
  const previous = loaded?.previous;

  return (
    <Modal onClose={saving ? undefined : onClose} size="lg" labelledBy={`${fieldId}-title`}>
      <header className="mb-4">
        <h2 id={`${fieldId}-title`} className="atelier-display text-2xl font-semibold">Fiche d’impression</h2>
        <p className="break-words text-sm text-stone-600">{request.partName} · réservée à l’admin</p>
      </header>
      {loadError ? (
        <p role="alert" className="text-sm text-rose-700">Impossible de charger la fiche. Ferme-la et réessaie.</p>
      ) : loaded === null ? (
        <p role="status" className="text-sm text-stone-600">Chargement de la fiche…</p>
      ) : (
        <form className="space-y-4" onSubmit={save}>
          {previous && (
            <section className="space-y-1 rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm text-violet-950">
              <h3 className="font-semibold">Tirage précédent · {previous.partName}</h3>
              {previous.filament && <p className="break-words">Bobines utilisées · {previous.filament}</p>}
              {loaded.own && (previous.profile || previous.settings) && (
                <details>
                  <summary className="cursor-pointer">Voir les réglages précédents</summary>
                  {previous.profile && <p className="mt-1 break-words font-medium">{previous.profile}</p>}
                  {previous.settings && <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{previous.settings}</p>}
                </details>
              )}
              {!loaded.own && (previous.profile || previous.settings) && <p>Les champs reprennent les réglages du tirage précédent.</p>}
            </section>
          )}
          {filament && (
            <div className="rounded-xl border border-stone-200 p-3 text-sm">
              <p className="font-semibold">Bobines de cette demande</p>
              <p className="break-words text-stone-700">{filament}</p>
            </div>
          )}
          <Field label="Profil du slicer" htmlFor={`${fieldId}-profile`}>
            <input id={`${fieldId}-profile`} className="field" placeholder="Ex. K2 · PLA · 0,20 mm" autoFocus
              maxLength={MAX_PRINT_PROFILE_LENGTH} value={draft.profile} disabled={saving}
              onChange={event => change('profile', event.target.value)} />
          </Field>
          <Field label="Réglages et notes" htmlFor={`${fieldId}-settings`}>
            <textarea id={`${fieldId}-settings`} className="field" rows={5}
              placeholder="Ex. Orientation à plat, 3 parois, supports arborescents"
              maxLength={MAX_PRINT_SETTINGS_LENGTH} value={draft.settings} disabled={saving}
              onChange={event => change('settings', event.target.value)} />
          </Field>
          {saved && <p role="status" className="text-sm text-emerald-800">Fiche enregistrée.</p>}
          {saveError && <p role="alert" className="text-sm text-rose-700">{saveError}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-secondary min-h-11" disabled={saving} onClick={onClose}>Fermer</button>
            <button type="submit" className="btn btn-primary min-h-11" disabled={saving}>
              {saving ? 'Enregistrement…' : 'Enregistrer la fiche'}
            </button>
          </div>
        </form>
      )}
      {(loadError || loaded === null) && (
        <div className="mt-4 flex justify-end">
          <button type="button" className="btn btn-secondary min-h-11" onClick={onClose}>Fermer</button>
        </div>
      )}
    </Modal>
  );
}
