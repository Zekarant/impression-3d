import { describe, expect, it } from 'vitest';
import { priceAfterPromotion, isValidPromotion, promotionDraft, readPromotionDraft } from './promotions';
import { buildQuote, estimatePrice, estimatePriceFromPrint } from './pricing';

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
});
