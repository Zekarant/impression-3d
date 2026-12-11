import { JPEG_PREFIX, preparePhoto } from './completion-photo';

export const MAX_GALLERY_TITLE = 120;
export const MAX_GALLERY_DESCRIPTION = 2000;
export const GALLERY_THUMB = { maxSide: 640, maxLength: 150_000 };
export const GALLERY_PHOTO = { maxSide: 1600, maxLength: 800_000 };

export function buildGalleryText(title, description) {
  const name = title.trim();
  const text = description.trim();
  if (!name) throw new RangeError('Donne un titre à la photo.');
  if (name.length > MAX_GALLERY_TITLE) throw new RangeError('Le titre dépasse 120 caractères.');
  if (text.length > MAX_GALLERY_DESCRIPTION) throw new RangeError('La description dépasse 2 000 caractères.');
  return { title: name, description: text };
}

// Une vignette légère pour la grille, et la photo complète chargée à l'ouverture.
export async function prepareGalleryPhotos(file) {
  const [thumb, image] = await Promise.all([
    preparePhoto(file, GALLERY_THUMB), preparePhoto(file, GALLERY_PHOTO),
  ]);
  return { thumb, image };
}

// Point de départ d'une demande « Je veux la même » : nom et description seulement.
export function gallerySource(item) {
  const intro = `Comme la pièce « ${item.title} » de la galerie.`;
  return {
    fromGallery: true,
    partName: item.title,
    description: (item.description ? `${intro}\n\n${item.description}` : intro).slice(0, 2000),
  };
}

export function jpegDataUrlToBlob(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(JPEG_PREFIX)) throw new Error('Photo introuvable.');
  const bytes = Uint8Array.from(atob(dataUrl.slice(JPEG_PREFIX.length)), char => char.charCodeAt(0));
  return new Blob([bytes], { type: 'image/jpeg' });
}

// La photo de fin d'impression est déjà réduite (1 600 px, sans métadonnées) :
// elle sert telle quelle de photo complète, et on n'en tire que la vignette.
export async function galleryPhotosFromCompletion(dataUrl) {
  const blob = jpegDataUrlToBlob(dataUrl);
  const image = dataUrl.length <= GALLERY_PHOTO.maxLength ? dataUrl : await preparePhoto(blob, GALLERY_PHOTO);
  return { thumb: await preparePhoto(blob, GALLERY_THUMB), image };
}
