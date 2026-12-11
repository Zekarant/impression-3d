import { expect, it } from 'vitest';
import { quoteFilamentDraft } from './quote-filaments';
import { buildQuote } from './pricing';

it('facture chaque matériau et le poids restant en appliquant la remise une seule fois', () => {
  const pricing = {
    filamentPricesByMaterial: { pla: 20, petg: 40 },
    promotion: { type: 'percent', value: 20, startsAt: 100, endsAt: 200 },
  };
  const quote = buildQuote({
    material: 'pla', grams: 100, hours: 2, now: 150,
    filaments: [{ label: 'Violet', material: 'pla', grams: 60 }, { label: 'Noir', material: 'petg', grams: 30 }],
    imported: { grams: 100, purgeGrams: 10 },
  }, pricing);
  expect(quote).toMatchObject({ total: 4.48, grams: 100, hours: 2, promotion: { discount: 1.12 }, gcode: { purgeGrams: 10 } });
  expect(quote.breakdown.filaments).toMatchObject([{ cost: 1.2 }, { cost: 1.2 }, { grams: 10, cost: 0.2, unassigned: true }]);
  expect(quoteFilamentDraft({ material: 'pla', estimate: quote }).map(row => row.grams)).toEqual(['60', '30']);
});

it('bloque un devis si le détail dépasse le poids total', () => {
  expect(buildQuote({ grams: 10, hours: 1, filaments: [{ grams: 20 }] })).toBeNull();
});

it('fait correspondre les couleurs et conserve les matériaux du G-code', () => {
  const request = { colorType: 'multi', material: 'pla', colors: [{ name: 'Noir', hex: '#111111' }, { name: 'Violet', hex: '#aa55ee' }] };
  const stats = { grams: 49, perFilament: [27, 22], filamentColors: ['#aa55ee', '#111111'], filamentMaterials: ['petg', 'pla'] };
  expect(quoteFilamentDraft(request, stats)).toMatchObject([
    { label: 'Violet', grams: '27', material: 'petg' },
    { label: 'Noir', grams: '22', material: 'pla' },
  ]);
});
