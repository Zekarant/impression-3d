import { expect, it } from 'vitest';
import { buildGalleryText, gallerySource, jpegDataUrlToBlob, MAX_GALLERY_DESCRIPTION, MAX_GALLERY_TITLE } from './gallery';

it('prépare une demande « Je veux la même » à partir d’une photo', () => {
  expect(gallerySource({ title: 'Vase', description: 'PLA soie' })).toEqual({
    fromGallery: true, partName: 'Vase', description: 'Comme la pièce « Vase » de la galerie.\n\nPLA soie',
  });
  expect(gallerySource({ title: 'Vase', description: '' }).description).toBe('Comme la pièce « Vase » de la galerie.');
  expect(gallerySource({ title: 'Vase', description: 'x'.repeat(MAX_GALLERY_DESCRIPTION) }).description).toHaveLength(2000);
});

it('reconvertit une photo JPEG enregistrée en fichier', async () => {
  const blob = jpegDataUrlToBlob(`data:image/jpeg;base64,${btoa('\xff\xd8\xff\xe0abc')}`);
  expect(blob.type).toBe('image/jpeg');
  expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 0xe0, 97, 98, 99]);
  for (const value of ['data:image/png;base64,AAAA', '', null]) expect(() => jpegDataUrlToBlob(value)).toThrow();
});

it('normalise le titre et la description facultative', () => {
  expect(buildGalleryText('  Support casque ', '  PETG noir\n0,2 mm  ')).toEqual({ title: 'Support casque', description: 'PETG noir\n0,2 mm' });
  expect(buildGalleryText('Vase', '   ')).toEqual({ title: 'Vase', description: '' });
});

it('exige un titre et borne les longueurs', () => {
  expect(() => buildGalleryText('  ', '')).toThrow(RangeError);
  expect(() => buildGalleryText('x'.repeat(MAX_GALLERY_TITLE + 1), '')).toThrow(RangeError);
  expect(() => buildGalleryText('Vase', 'x'.repeat(MAX_GALLERY_DESCRIPTION + 1))).toThrow(RangeError);
  expect(buildGalleryText('x'.repeat(MAX_GALLERY_TITLE), 'x'.repeat(MAX_GALLERY_DESCRIPTION)).title).toHaveLength(MAX_GALLERY_TITLE);
});
