import { doc, getDocFromServer } from 'firebase/firestore';
import { db } from '../firebase/config';

const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_SIDE = 1600;
const MAX_DATA_LENGTH = 800_000;
export const JPEG_PREFIX = 'data:image/jpeg;base64,';

export function prepareCompletionPhoto(file) {
  return preparePhoto(file);
}

// Réduit une photo en JPEG (sans métadonnées) qui tient dans `maxLength` caractères.
export async function preparePhoto(file, { maxSide = MAX_SIDE, maxLength = MAX_DATA_LENGTH } = {}) {
  if (!/^image\/(?:jpeg|png|webp|heic|heif|avif)$/.test(file.type)) {
    throw new Error('Choisis une photo JPEG, PNG ou WebP.');
  }
  if (file.size > MAX_SOURCE_BYTES) throw new Error('Choisis une photo de 20 Mo maximum.');

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // Le réencodage retire les métadonnées intégrées à la photo d’origine.
    for (const quality of [0.85, 0.65, 0.5]) {
      const photo = canvas.toDataURL('image/jpeg', quality);
      if (photo.startsWith(JPEG_PREFIX) && photo.length <= maxLength) return photo;
    }
  } catch {
    throw new Error('Cette photo ne peut pas être ouverte. Essaie avec une image JPEG ou PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
  throw new Error('La photo reste trop volumineuse. Essaie avec une image plus petite.');
}

export async function loadCompletionPhoto(requestId, version = null) {
  const snap = await getDocFromServer(doc(db, 'requests', requestId, 'photos', 'completion'));
  const photo = snap.data();
  if ((photo?.version ?? null) !== version) throw new Error('La photo a changé. Rouvre la demande.');
  const image = photo?.image;
  if (typeof image !== 'string' || !image.startsWith(JPEG_PREFIX)) throw new Error('Photo introuvable.');
  return image;
}
