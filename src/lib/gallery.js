import { preparePhoto } from './completion-photo';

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
