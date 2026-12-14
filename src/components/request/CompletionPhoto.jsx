import { useState } from 'react';
import { ImageIcon } from 'lucide-react';
import { loadCompletionPhoto } from '../../lib/completion-photo';

export default function CompletionPhoto({ requestId, version = null }) {
  const [photo, setPhoto] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const showPhoto = async () => {
    setLoading(true);
    setError(false);
    try {
      setPhoto(await loadCompletionPhoto(requestId, version));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-3">
      {photo ? (
        <figure>
          <img src={photo} alt="Photo de la pièce terminée"
            className="max-h-80 max-w-full rounded-xl border border-stone-200 object-contain" />
          <figcaption className="mt-1 text-sm text-stone-600">Photo de la pièce terminée</figcaption>
        </figure>
      ) : (
        <button type="button" className="btn btn-secondary min-h-11" disabled={loading} onClick={showPhoto}>
          <ImageIcon size={17} aria-hidden="true" />
          {loading ? 'Chargement de la photo…' : 'Voir la photo de la pièce'}
        </button>
      )}
      {error && <p role="alert" className="mt-1 text-sm text-rose-700">La photo est momentanément inaccessible. Réessaie.</p>}
    </div>
  );
}
