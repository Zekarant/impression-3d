import { describe, expect, it, vi } from 'vitest';
import { findPreviousPrintRecipe, repeatRequestId, updatePrintRecipe } from './print-recipe';

describe('fiche d’impression', () => {
  it('ne rattache ni une demande ordinaire ni une pièce issue de la galerie', () => {
    expect(repeatRequestId({ id: 'ready', status: 'completed' })).toBe('ready');
    expect(repeatRequestId({ id: 'done', status: 'picked_up' })).toBe('done');
    expect(repeatRequestId({ id: 'ready', status: 'completed', fromGallery: true })).toBeUndefined();
    expect(repeatRequestId({ id: 'pending', status: 'pending' })).toBeUndefined();
    expect(repeatRequestId({ id: 'requests/foreign', status: 'completed' })).toBeUndefined();
  });

  it('garde la dernière consommation enregistrée et refuse un formulaire périmé', () => {
    const request = { filamentUsed: [{ spoolName: 'PLA noir', grams: 32.5 }] };
    const first = updatePrintRecipe(request, null, { profile: ' Profil K2 ', settings: ' 3 parois ' }, 0);
    expect(first).toEqual({ profile: 'Profil K2', settings: '3 parois', filament: '32,5 g · PLA noir', revision: 1 });
    expect(updatePrintRecipe({}, first, { profile: 'K2', settings: '4 parois' }, 1))
      .toMatchObject({ filament: first.filament, revision: 2 });
    expect(() => updatePrintRecipe(request, first, { profile: 'K2', settings: '' }, 0)).toThrow('La fiche a changé');
  });

  it('ne charge pas la fiche d’un autre demandeur et arrête les liens circulaires', async () => {
    const start = { id: 'current', ownerUid: 'ada', repeatOf: 'previous' };
    const recipe = vi.fn();
    await expect(findPreviousPrintRecipe(start, () => ({ ownerUid: 'bob' }), recipe)).resolves.toBeNull();
    expect(recipe).not.toHaveBeenCalled();
    const loadCycle = vi.fn(() => ({ ownerUid: 'ada', repeatOf: 'current' }));
    await expect(findPreviousPrintRecipe(start, loadCycle, recipe)).resolves.toBeNull();
    expect(loadCycle).toHaveBeenCalledTimes(1);
  });
});
