import { expect, it } from 'vitest';
import { safeModelLink } from './model-links';

it('accepte les liens web absolus et retire les espaces extérieurs', () => {
  expect(safeModelLink(' https://example.test/pièce ')).toBe('https://example.test/pi%C3%A8ce');
  expect(safeModelLink('http://example.test/model')).toBe('http://example.test/model');
});

it.each(['', '/modele.stl', '//example.test/model', 'file:///modele.stl',
  'data:text/plain,modele', 'https://user@example.test/model', 'https:///model'])(
  'refuse un lien vide, ambigu ou hors HTTP(S) (%s)', value => {
    expect(safeModelLink(value)).toBeNull();
  },
);
