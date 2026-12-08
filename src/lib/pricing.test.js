import { describe, it, expect } from 'vitest';
import { estimatePrice, estimatePriceFromPrint, DEFAULT_PRICING } from './pricing';

describe('estimatePrice (à partir du volume)', () => {
  it('calcule poids, durée et prix avec les tarifs par défaut', () => {
    // 100 cm³ : volume effectif = 100 × (0,30 + 0,70 × 0,20) = 44 cm³
    const r = estimatePrice({ volumeCm3: 100 });
    expect(r.grams).toBeCloseTo(44 * 1.24, 5);            // 54,56 g
    expect(r.hours).toBeCloseTo(100 / 12, 5);             // 8,33 h
    expect(r.filamentCost).toBeCloseTo(0.05456 * 25, 5);  // 1,364 €
    expect(r.machineCost).toBeCloseTo((100 / 12) * 1.5, 5);
    expect(r.total).toBeCloseTo(r.filamentCost + r.machineCost, 5);
  });

  it('multiplie tout par la quantité', () => {
    const one = estimatePrice({ volumeCm3: 50 });
    const three = estimatePrice({ volumeCm3: 50, quantity: 3 });
    expect(three.total).toBeCloseTo(one.total * 3, 8);
    expect(three.grams).toBeCloseTo(one.grams * 3, 8);
    expect(three.hours).toBeCloseTo(one.hours * 3, 8);
  });

  it('applique la marge', () => {
    const base = estimatePrice({ volumeCm3: 50 });
    const withMargin = estimatePrice({ volumeCm3: 50 }, { margin: 0.1 });
    expect(withMargin.total).toBeCloseTo(base.total * 1.1, 8);
  });

  it('utilise la densité du matériau quand elle est fournie', () => {
    const pla = estimatePrice({ volumeCm3: 100, density: 1.24 });
    const abs = estimatePrice({ volumeCm3: 100, density: 1.04 });
    expect(abs.grams).toBeLessThan(pla.grams);
  });

  it('renvoie null sans volume exploitable', () => {
    expect(estimatePrice({ volumeCm3: 0 })).toBeNull();
    expect(estimatePrice({ volumeCm3: -5 })).toBeNull();
    expect(estimatePrice({})).toBeNull();
  });

  it('ne divise jamais par zéro si la vitesse est nulle', () => {
    const r = estimatePrice({ volumeCm3: 10 }, { speedCm3PerHour: 0 });
    expect(Number.isFinite(r.hours)).toBe(true);
  });
});

describe('estimatePriceFromPrint (à partir du G-code)', () => {
  it('additionne filament et machine sur les valeurs réelles', () => {
    // 100 g × 25 €/kg = 2,50 € ; 2 h × 1,5 €/h = 3 €
    const r = estimatePriceFromPrint({ grams: 100, hours: 2 });
    expect(r.filamentCost).toBeCloseTo(2.5, 8);
    expect(r.machineCost).toBeCloseTo(3, 8);
    expect(r.total).toBeCloseTo(5.5, 8);
    expect(r.source).toBe('gcode');
  });

  it('applique quantité et marge', () => {
    const r = estimatePriceFromPrint({ grams: 100, hours: 2, quantity: 2 }, { margin: 0.1 });
    expect(r.total).toBeCloseTo(5.5 * 1.1 * 2, 8);
    expect(r.grams).toBe(200);
    expect(r.hours).toBe(4);
  });

  it('accepte un seul des deux (poids seul ou durée seule)', () => {
    expect(estimatePriceFromPrint({ grams: 40, hours: 0 }).total).toBeCloseTo(1, 8);
    expect(estimatePriceFromPrint({ grams: 0, hours: 1 }).total).toBeCloseTo(1.5, 8);
  });

  it('renvoie null sans aucune donnée', () => {
    expect(estimatePriceFromPrint({ grams: 0, hours: 0 })).toBeNull();
  });

  it('utilise les tarifs par défaut quand aucun n\'est fourni', () => {
    expect(DEFAULT_PRICING.filamentPricePerKg).toBe(25);
    expect(estimatePriceFromPrint({ grams: 1000, hours: 0 }).total).toBeCloseTo(25, 8);
  });
});