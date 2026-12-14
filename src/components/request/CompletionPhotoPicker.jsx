import { useState } from 'react';
import { Camera } from 'lucide-react';
import { prepareCompletionPhoto } from '../../lib/completion-photo';

export default function CompletionPhotoPicker({ photo, onPhoto, preparing, onPreparing, replacing = false }) {
  const [error, setError] = useState('');

  const choosePhoto = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    setError('');
    onPreparing(true);
    try {
      onPhoto(await prepareCompletionPhoto(file));
    } catch (problem) {
      setError(problem.message);
    } finally {
      onPreparing(false);
    }
  };

  return (
    <div className="space-y-2">
      {photo && <img src={photo} alt="Aperçu de la photo à envoyer"
        className="max-h-48 max-w-full rounded-lg object-contain" />}
      <div className="flex flex-wrap gap-2">
        <label className="btn btn-secondary min-h-11 cursor-pointer has-[:focus-visible]:outline-2">
          <Camera size={17} aria-hidden="true" />
          {photo || replacing ? 'Choisir une autre photo' : 'Ajouter une photo'}
          <input type="file" accept="image/*" className="sr-only" onChange={choosePhoto} />
        </label>
        {photo && <button type="button" className="btn btn-ghost min-h-11" onClick={() => { onPhoto(''); setError(''); }}>
          Retirer la sélection
        </button>}
      </div>
      {preparing && <p role="status" className="text-sm text-stone-600">Préparation de la photo…</p>}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    </div>
  );
}
