import { useEffect, useState } from 'react';
import { storage } from '../lib/storage';

// Abonnement à la galerie, ouvert seulement par les vues qui l'affichent
// (les vignettes ne sont pas chargées sur les autres pages).
export function useGallery() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => storage.subscribeGallery(next => {
    setItems(next);
    setError(false);
  }, err => {
    console.warn('Galerie indisponible :', err);
    setError(true);
  }), []);

  return { items, error };
}
