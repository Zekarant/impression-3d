import { describe, expect, it } from 'vitest';
import { prepareOfficialQuote } from './official-quote.js';
import { officialQuote, printEstimate } from './quote-order.js';
import { sellerFromEnv } from './terms.js';

const now = Date.parse('2026-12-16T12:00:00Z');
const pricing = {
  machineHourlyRate: 1.5, filamentPricesByMaterial: { pla: 13, petg: 15 },
  promotions: [{ type: 'percent', value: 20, startsAt: now - 1000, endsAt: now + 1000 }],
};
const request = { status: 'pending', material: 'pla', quantity: 3, estimate: { source: 'volume', total: 0.1 } };
const expected = { status: 'pending', editVersion: 0, quotedAt: null };
const draft = {
  grams: 100, hours: 2, override: null, previewTotal: 3.52, pickupBy: '2026-12-20',
  rightsStatus: 'original', filaments: [{ label: 'PETG noir', grams: 50, material: 'petg' }],
  imported: { grams: 100, perFilament: [50, 50], purgeGrams: 10 },
};
const make = overrides => prepareOfficialQuote({ request, expected, draft, pricing, seller: sellerFromEnv(), now, ...overrides });

describe('calcul officiel du devis', () => {
  it('recalcule le devis avec les tarifs, la promotion et les mesures de toutes les pièces', () => {
    const patch = make();
    expect(patch).toMatchObject({
      status: 'quoted', quotedAt: now, quote: { total: 3.52, promotion: { discount: 0.88 },
        gcode: { purgeGrams: 10 }, breakdown: { filamentCost: 1.4, machineCost: 3 },
        order: { pickupBy: '2026-12-20' } },
    });
    expect(patch).not.toHaveProperty('estimate');
  });

  it('refuse un prix affiché obsolète, une quantité fractionnaire ou une demande modifiée', () => {
    expect(() => make({ draft: { ...draft, previewTotal: 0.1 } })).toThrow('quote-price-changed');
    expect(() => make({ request: { ...request, quantity: 1.5 } })).toThrow('invalid-quantity');
    expect(() => make({ request: { ...request, editVersion: 1 } })).toThrow('request-changed');
  });

  it('garde le prix manuel explicite et permet une validation sans prix', () => {
    expect(make({ draft: { ...draft, override: 6, previewTotal: 6 } })).toMatchObject({ quote: { total: 6, adjusted: true } });
    expect(make({ draft: null })).toEqual({ status: 'accepted', quote: null, quotedAt: null, quoteAcceptance: null });
    expect(() => make({ draft: { ...draft, rightsStatus: 'blocked' } })).toThrow('invalid-quote');
  });

  it('lit les anciens devis et garde les estimations hors du prix officiel', () => {
    expect(officialQuote(request)).toBeNull();
    expect(printEstimate(request)).toEqual(request.estimate);
    const legacy = { estimate: { source: 'quote', total: 4 } };
    expect(officialQuote(legacy)).toEqual(legacy.estimate);
    expect(officialQuote({ ...legacy, status: 'pending' })).toBeNull();
    expect(printEstimate({ ...legacy, quote: null })).toBeNull();
  });
});
