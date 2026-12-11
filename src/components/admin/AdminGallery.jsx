// Galerie publique — ajout, modification et suppression des photos (propriétaire).

import { useId, useRef, useState } from 'react';
import { Images, Pencil, Plus, Trash2 } from 'lucide-react';
import { useGallery } from '../../hooks/useGallery';
import { buildGalleryText, MAX_GALLERY_DESCRIPTION, MAX_GALLERY_TITLE, prepareGalleryPhotos } from '../../lib/gallery';
import { storage } from '../../lib/storage';
import Field from '../ui/Field';

const EMPTY_DRAFT = { title: '', description: '' };

function GalleryTextFields({ id, draft, disabled, onChange }) {
  return (
    <>
      <Field label="Titre" htmlFor={`${id}-title`}>
        <input id={`${id}-title`} className="field" maxLength={MAX_GALLERY_TITLE} required disabled={disabled}
          value={draft.title} onChange={event => onChange({ ...draft, title: event.target.value })} />
      </Field>
      <Field label="Description (facultative)" htmlFor={`${id}-description`}>
        <textarea id={`${id}-description`} className="field" rows={3} maxLength={MAX_GALLERY_DESCRIPTION} disabled={disabled}
          placeholder="Matière, réglages, usage…"
          value={draft.description} onChange={event => onChange({ ...draft, description: event.target.value })} />
      </Field>
    </>
  );
}

function GalleryItemRow({ item }) {
  const id = useId();
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action, message) => {
    setBusy(true);
    setError('');
    try {
      await action();
      return true;
    } catch (err) {
      console.error(message, err);
      setError(err instanceof RangeError ? err.message : message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async event => {
    event.preventDefault();
    if (await run(() => storage.updateGalleryItem(item.id, draft), 'La photo n’a pas pu être modifiée.')) setDraft(null);
  };

  const remove = () => {
    if (!window.confirm(`Retirer « ${item.title} » de la galerie ?`)) return;
    run(() => storage.deleteGalleryItem(item.id), 'La photo n’a pas pu être supprimée.');
  };

  return (
    <li className="card flex flex-wrap gap-3 p-3">
      <img src={item.thumb} alt="" className="h-20 w-28 shrink-0 rounded-lg bg-stone-100 object-cover" />
      <div className="min-w-0 flex-1">
        {draft ? (
          <form className="space-y-2" onSubmit={save}>
            <GalleryTextFields id={id} draft={draft} disabled={busy} onChange={setDraft} />
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setDraft(null)}>Annuler</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
            </div>
          </form>
        ) : (
          <>
            <p className="font-semibold">{item.title}</p>
            {item.description && <p className="line-clamp-2 text-sm text-stone-600">{item.description}</p>}
            <div className="mt-2 flex flex-wrap gap-3">
              <button type="button" className="atelier-link text-sm" disabled={busy}
                onClick={() => setDraft({ title: item.title, description: item.description })}>
                <Pencil size={14} aria-hidden="true" /> Modifier
              </button>
              <button type="button" className="atelier-link text-sm text-rose-700" disabled={busy} onClick={remove}>
                <Trash2 size={14} aria-hidden="true" /> Supprimer
              </button>
            </div>
          </>
        )}
        {error && <p role="alert" className="mt-1 text-sm text-rose-700">{error}</p>}
      </div>
    </li>
  );
}

export default function AdminGallery() {
  const id = useId();
  const fileInput = useRef(null);
  const { items, error: loadError } = useGallery();
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [file, setFile] = useState(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const add = async event => {
    event.preventDefault();
    if (!file || adding) return;
    setAdding(true);
    setError('');
    try {
      buildGalleryText(draft.title, draft.description);
      await storage.addGalleryItem(draft, await prepareGalleryPhotos(file));
      setDraft(EMPTY_DRAFT);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
    } catch (err) {
      console.error('Ajout à la galerie impossible :', err);
      setError(err instanceof RangeError || /photo/i.test(err.message) ? err.message : 'La photo n’a pas pu être ajoutée. Réessaie.');
    } finally {
      setAdding(false);
    }
  };

  return (
    <section className="mt-8 border-t border-zinc-200 pt-6" aria-labelledby={`${id}-heading`}>
      <div className="mb-4 flex items-center gap-2">
        <Images className="h-4 w-4 text-zinc-500" aria-hidden="true" />
        <h3 id={`${id}-heading`} className="text-sm font-mono tracking-wider text-zinc-700">GALERIE</h3>
        {items && <span className="text-xs text-zinc-500">{items.length} photo{items.length > 1 ? 's' : ''}</span>}
      </div>

      <form className="card mb-4 space-y-3 p-4" onSubmit={add}>
        <Field label="Photo" htmlFor={`${id}-file`}>
          <input id={`${id}-file`} ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif"
            className="field" required disabled={adding} onChange={event => setFile(event.target.files?.[0] ?? null)} />
        </Field>
        <GalleryTextFields id={id} draft={draft} disabled={adding} onChange={setDraft} />
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <div className="flex justify-end">
          <button type="submit" className="btn btn-primary" disabled={adding || !file}>
            <Plus size={16} aria-hidden="true" /> {adding ? 'Ajout…' : 'Ajouter à la galerie'}
          </button>
        </div>
      </form>

      {loadError ? (
        <p role="alert" className="text-sm text-rose-700">Impossible de charger la galerie.</p>
      ) : items?.length ? (
        <ul className="space-y-2">{items.map(item => <GalleryItemRow key={item.id} item={item} />)}</ul>
      ) : items && <p className="text-sm italic text-zinc-400">Aucune photo dans la galerie.</p>}
    </section>
  );
}
