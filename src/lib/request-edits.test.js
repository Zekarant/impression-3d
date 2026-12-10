import { describe, expect, it } from 'vitest';
import { needsNewQuote, requestChanges, requestEditPatch } from './request-edits';

const black = { name: 'Noir', hex: '#1a1a1a' };
const white = { name: 'Blanc', hex: '#ffffff' };
const quote = {
  id: 'r1', status: 'quoted', quotedAt: 123, estimate: { total: 5, source: 'quote' },
  colorType: 'mono', color: black, colors: [], file: { name: 'piece.stl', fileId: 'original' },
  link: '', quantity: 1,
};

describe('modification d’une demande', () => {
  it('ne modifie rien si le formulaire n’a pas changé', () => {
    expect(requestChanges(quote, { ...quote, color: { ...black } })).toEqual({});
    expect(requestEditPatch(quote, quote, {})).toEqual({});
  });

  it('garde le devis actuel pour une nouvelle teinte monochrome', () => {
    const changes = requestChanges(quote, { ...quote, color: white });
    expect(needsNewQuote(changes)).toBe(false);
    expect(requestEditPatch(quote, quote, changes)).toEqual({ color: white, editVersion: 1 });
  });

  it.each([{ quantity: 3 }, { file: null }, { link: 'https://example.test/other' },
    { colorType: 'multi', color: null, colors: [black, white] }])(
    'annule le devis en cours pour un changement qui nécessite un nouveau chiffrage (%j)',
    (draft) => {
      const changes = requestChanges(quote, { ...quote, ...draft });
      expect(needsNewQuote(changes)).toBe(true);
      expect(requestEditPatch(quote, quote, changes)).toMatchObject({
        ...changes, editVersion: 1, status: 'pending', estimate: null, quotedAt: null, volumeCm3: null,
      });
    },
  );

  it('refuse une feuille de modification ouverte sur une version dépassée', () => {
    expect(() => requestEditPatch({ ...quote, editVersion: 1 }, quote, { quantity: 2 }))
      .toThrow(expect.objectContaining({ code: 'request-changed' }));
  });
});
