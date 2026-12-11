import { useCallback, useEffect, useMemo, useState } from 'react';
import { reviewCandidates } from '../lib/feedback';
import { storage } from '../lib/storage';

// Pièces récupérées par le demandeur qui n'ont pas encore d'avis.
// `toReview` : Set des ids concernés (vide tant que la vérification n'a pas répondu).
export function useReviewReminders(requests, uid) {
  const candidates = useMemo(() => reviewCandidates(requests, uid), [requests, uid]);
  const key = candidates.join(',');
  const [reviewed, setReviewed] = useState(null);

  const refresh = useCallback(() => {
    const ids = key ? key.split(',') : [];
    const lookup = ids.length ? storage.withFeedback(ids) : Promise.resolve(new Set());
    return lookup.then(setReviewed,
      error => console.warn('Vérification des avis impossible :', error));
  }, [key]);

  useEffect(() => { refresh(); }, [refresh]);

  const toReview = useMemo(() => new Set(reviewed ? candidates.filter(id => !reviewed.has(id)) : []),
    [candidates, reviewed]);
  return { toReview, refresh };
}
