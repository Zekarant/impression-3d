import { expect, it } from 'vitest';
import { buildGalleryText, jpegDataUrlToBlob, MAX_GALLERY_DESCRIPTION, MAX_GALLERY_TITLE } from './gallery';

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
