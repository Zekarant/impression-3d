import { describe, expect, it } from 'vitest';
import { configuredPromotions, priceAfterPromotion, isValidPromotion, promotionDraft, readPromotionDraft } from './promotions';
import { buildQuote, estimatePrice, estimatePriceFromPrint, priceGrid } from './pricing';

const start = new Date(2026, 11, 11, 10).getTime();
const end = start + 3_600_000;
const percent = { type: 'percent', value: 20, startsAt: start, endsAt: end };
const free = { ...percent, type: 'free', value: 1, minimumQuantity: 3 };

describe('promotion sur une impression', () => {
  it('applique la remise à partir du début et expire exactement à la fin', () => {
    expect(priceAfterPromotion(5.5, 1, percent, start - 1)).toEqual({ total: 5.5 });
    expect(priceAfterPromotion(5.5, 1, percent, start)).toMatchObject({ total: 4.4, promotion: { discount: 1.1 } });
    expect(priceAfterPromotion(5.5, 1, percent, end)).toEqual({ total: 5.5 });
  });

  it('offre des exemplaires à partir du seuil sans réduire le poids ni la durée', () => {
    const pricing = { promotion: free };
    const estimate = quantity => estimatePriceFromPrint({ grams: 100, hours: 2, quantity, now: start }, pricing);
    expect(estimate(2)).toMatchObject({ total: 11, grams: 200, hours: 4 });
    expect(estimate(3)).toMatchObject({ total: 11, grams: 300, hours: 6, promotion: { discount: 5.5 } });
    expect(estimate(6)).toMatchObject({ total: 27.5, grams: 600, hours: 12, promotion: { discount: 5.5 } });
  });

  it('applique la promotion aux estimations par volume et aux forfaits', () => {
    const pricing = { promotion: percent };
    const quote = buildQuote({ total: 15, now: start }, pricing);
    expect(quote).toMatchObject({ total: 12, promotion: { originalTotal: 15, discount: 3 } });
    expect(estimatePrice({ volumeCm3: 50, now: start }, pricing).promotion.discount).toBeGreaterThan(0);
    expect(buildQuote({ grams: 100, hours: 2, total: 4, now: start }, pricing))
      .toMatchObject({ total: 4, breakdown: { adjustment: -0.4 }, promotion: { discount: 1.1 } });
  });

  it('refuse les périodes et seuils incohérents et restaure les dates locales', () => {
    expect(isValidPromotion({ ...percent, value: 101 })).toBe(false);
    expect(isValidPromotion({ ...free, value: 4 })).toBe(false);
    expect(isValidPromotion({ ...free, endsAt: start })).toBe(false);
    expect(readPromotionDraft(promotionDraft(free))).toEqual(free);
    expect(readPromotionDraft({ ...promotionDraft(free), enabled: false })).toBeNull();
  });

  it('choisit la meilleure offre éligible sans cumuler les remises', () => {
    const pricing = { promotions: [percent, free] };
    expect(estimatePriceFromPrint({ grams: 100, hours: 2, quantity: 3, now: start }, pricing))
      .toMatchObject({ total: 11, promotion: { originalTotal: 16.5, discount: 5.5 } });
    expect(buildQuote({ grams: 300, hours: 6, quantity: 6, now: start }, pricing))
      .toMatchObject({ total: 13.2, promotion: { originalTotal: 16.5, discount: 3.3 } });
    expect(priceGrid(pricing, 'pla', 3, start).examples[0])
      .toMatchObject({ grams: 30, hours: 3, total: 3.5, promotion: { originalTotal: 5.25, discount: 1.75 } });
  });

  it('ignore les offres désactivées et planifiées, et lit l’ancien format sans les cumuler', () => {
    expect(configuredPromotions({ promotion: percent })).toEqual([percent]);
    expect(configuredPromotions({ promotions: [], promotion: percent })).toEqual([]);
    const inactive = [{ ...percent, value: 100, enabled: false }, { ...percent, value: 80, startsAt: start + 1 }];
    expect(priceAfterPromotion(20, 1, [percent, ...inactive], start))
      .toMatchObject({ total: 16, promotion: { discount: 4 } });
  });

  it('donne les tarifs remisés du matériau et de la machine pour la quantité choisie', () => {
    const pricing = { filamentPricesByMaterial: { petg: 30 }, promotions: [percent, free] };
    expect(priceGrid(pricing, 'petg', 1, start)).toMatchObject({
      filamentPrice: { total: 24, promotion: { originalTotal: 30 } },
      machinePrice: { total: 1.2, promotion: { originalTotal: 1.5 } },
    });
    expect(priceGrid(pricing, 'petg', 3, start)).toMatchObject({
      filamentPrice: { total: 20, promotion: { originalTotal: 30 } },
      machinePrice: { total: 1, promotion: { originalTotal: 1.5 } },
    });
    expect(priceGrid(pricing, 'petg', 3, end)).toMatchObject({
      filamentPrice: { total: 30 },
      machinePrice: { total: 1.5 },
    });
    expect(priceGrid({ promotions: [free] }, 'pla', 2, start).filamentPrice).toEqual({ total: 25 });
  });
});
