// Réglages · avis : rattrape les avis enregistrés avant la publication automatique.

import { useState } from 'react';
import { Star } from 'lucide-react';
import { storage } from '../../lib/storage';

export default function AdminReviews({ requests }) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const candidates = requests.filter(request => request.status === 'picked_up' && request.reviewHidden !== true);

  const run = async () => {
    setRunning(true);
    setResult(null);
    try {
      const count = await storage.publishMissingReviews(candidates);
      setResult({ ok: true, count });
    } catch (error) {
      console.error('Publication des anciens avis impossible :', error);
      setResult({ ok: false });
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="card mb-5 p-4" aria-labelledby="admin-reviews-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="admin-reviews-title" className="flex items-center gap-2 font-semibold">
            <Star size={16} aria-hidden="true" /> Avis sur l’accueil
          </h3>
          <p className="text-sm text-zinc-500">
            Les nouveaux avis s’affichent tout seuls. Publie ici ceux enregistrés avant : la note toujours,
            le commentaire seulement si son auteur l’a accepté. Les avis que tu as masqués restent masqués.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" disabled={running || candidates.length === 0} onClick={run}>
          {running ? 'Publication…' : 'Publier les avis existants'}
        </button>
      </div>
      {result && (
        <p role={result.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${result.ok ? 'text-emerald-800' : 'text-rose-700'}`}>
          {!result.ok ? 'La publication a échoué. Réessaie.'
            : result.count === 0 ? 'Tous les avis étaient déjà publiés.'
            : `${result.count} avis publié${result.count > 1 ? 's' : ''}.`}
        </p>
      )}
    </section>
  );
}
