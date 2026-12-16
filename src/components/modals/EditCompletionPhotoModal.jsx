import { useId, useState } from 'react';
import { storage } from '../../lib/storage';
import CompletionPhotoPicker from '../request/CompletionPhotoPicker';
import Modal from '../ui/Modal';

export default function EditCompletionPhotoModal({ request, onClose }) {
  const titleId = useId();
  const [expected] = useState(request);
  const [photo, setPhoto] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const replacing = expected.hasCompletionPhoto === true;

  const save = async (event) => {
    event.preventDefault();
    if (!photo || preparing || saving) return;
    setSaving(true);
    setError('');
    try {
      await storage.setCompletionPhoto(expected, photo);
      setSaved(true);
    } catch (problem) {
      setError(!problem.code || problem.code === 'request-changed' ? problem.message
        : 'La photo n’a pas pu être enregistrée. Réessaie.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={saving ? undefined : onClose} labelledBy={titleId}>
      <header className="mb-4">
        <h2 id={titleId} className="atelier-display text-2xl font-semibold">
          {replacing ? 'Remplacer la photo' : 'Ajouter une photo'}
        </h2>
        <p className="text-sm text-stone-600">{expected.partName}</p>
      </header>
      {saved ? (
        <div className="space-y-4">
          <p role="status" className="text-sm text-emerald-800">Photo enregistrée dans « Mes demandes ».</p>
          <div className="flex justify-end">
            <button type="button" className="btn btn-primary min-h-11" onClick={onClose} autoFocus>Fermer</button>
          </div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={save}>
          <p className="text-sm text-stone-700">Visible dans « Mes demandes » par le demandeur.
            {replacing && ' La nouvelle photo demandera son propre accord pour la galerie.'}
          </p>
          <fieldset disabled={preparing || saving}>
            <CompletionPhotoPicker photo={photo} onPhoto={setPhoto} preparing={preparing} onPreparing={setPreparing} replacing={replacing} />
          </fieldset>
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-secondary min-h-11" disabled={saving} onClick={onClose}>Annuler</button>
            <button type="submit" className="btn btn-primary min-h-11" disabled={!photo || saving || preparing}>
              {saving ? 'Enregistrement…' : 'Enregistrer la photo'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
