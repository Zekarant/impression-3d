import { expect, it } from 'vitest';
import { buildGalleryText, MAX_GALLERY_DESCRIPTION, MAX_GALLERY_TITLE } from './gallery';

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
