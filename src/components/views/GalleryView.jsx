import { useEffect, useId, useState } from 'react';
import { Images } from 'lucide-react';
import { useGallery } from '../../hooks/useGallery';
import { storage } from '../../lib/storage';
import { gallerySource } from '../../lib/gallery';
import EmptyState from '../ui/EmptyState';
import Modal from '../ui/Modal';
import SectionHeader from '../ui/SectionHeader';

function GalleryPhotoModal({ item, onRequest, onClose }) {
  const titleId = useId();
  const [photo, setPhoto] = useState('');
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    storage.loadGalleryPhoto(item.id).then(image => { if (active) setPhoto(image); },
      () => { if (active) setError(true); });
    return () => { active = false; };
  }, [item.id]);

  return (
    <Modal size="lg" onClose={onClose} labelledBy={titleId}>
      <img src={photo || item.thumb} alt={item.title}
        className="mb-4 max-h-[70vh] w-full rounded-xl border border-stone-200 bg-stone-50 object-contain" />
      {error && <p role="alert" className="mb-2 text-sm text-rose-700">La photo en grand est indisponible, voici la vignette.</p>}
      <h2 id={titleId} className="atelier-display text-2xl font-bold">{item.title}</h2>
      {item.description && <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700 [overflow-wrap:anywhere]">{item.description}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Fermer</button>
        {onRequest && <button type="button" className="btn btn-primary" onClick={() => onRequest(gallerySource(item))}>
          Je veux la même
        </button>}
      </div>
    </Modal>
  );
}

export default function GalleryView({ onRequest }) {
  const { items, error } = useGallery();
  const [openId, setOpenId] = useState(null);
  const open = items?.find(item => item.id === openId);

  return (
    <div>
      <SectionHeader eyebrow="/ Réalisations" title="Galerie" desc="Quelques pièces sorties de l’imprimante." />
      {error ? (
        <p role="alert" className="text-sm text-rose-700">La galerie est momentanément indisponible. Réessaie plus tard.</p>
      ) : items === null ? (
        <p role="status" className="text-sm text-stone-600">Chargement de la galerie…</p>
      ) : items.length === 0 ? (
        <EmptyState icon={Images} title="Pas encore de photos" desc="Les premières réalisations arrivent bientôt." />
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(item => (
            <li key={item.id} className="card overflow-hidden">
              <button type="button" className="block w-full text-left" onClick={() => setOpenId(item.id)}>
                <img src={item.thumb} alt="" loading="lazy" className="aspect-[4/3] w-full bg-stone-100 object-cover" />
                <span className="block p-3">
                  <span className="block font-semibold">{item.title}</span>
                  {item.description && <span className="mt-1 line-clamp-2 block text-sm text-stone-600">{item.description}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <GalleryPhotoModal item={open} onRequest={onRequest} onClose={() => setOpenId(null)} />}
    </div>
  );
}
