import { describe, it, expect } from 'vitest';
import { estimatePrice, estimatePriceFromPrint, priceGrid, DEFAULT_PRICING } from './pricing';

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

describe('source de l\'estimation', () => {
  it('« gcode » par défaut, « manual » quand le demandeur saisit les valeurs', () => {
    expect(estimatePriceFromPrint({ grams: 10, hours: 1 }).source).toBe('gcode');
    expect(estimatePriceFromPrint({ grams: 10, hours: 1, source: 'manual' }).source).toBe('manual');
  });
});

describe('priceGrid (grille tarifaire publique)', () => {
  it('affiche les tarifs par défaut', () => {
    const g = priceGrid();
    expect(g.perKg).toBe(25);
    expect(g.perHour).toBe(1.5);
    expect(g.examples.length).toBeGreaterThanOrEqual(3);
  });

  it('inclut la marge dans les tarifs affichés (ce qu\'on voit est ce qui est appliqué)', () => {
    const g = priceGrid({ filamentPricePerKg: 20, machineHourlyRate: 2, margin: 0.5 });
    expect(g.perKg).toBe(30);
    expect(g.perHour).toBe(3);
  });

  it('chaque exemple vaut exactement le prix calculé pour ce poids et cette durée', () => {
    const pricing = { filamentPricePerKg: 30, machineHourlyRate: 2, margin: 0.2 };
    for (const e of priceGrid(pricing).examples) {
      const direct = estimatePriceFromPrint({ grams: e.grams, hours: e.hours }, pricing).total;
      expect(e.total).toBeCloseTo(direct, 8);
      // cohérent avec les tarifs affichés : poids/1000 × €/kg + durée × €/h
      const g = priceGrid(pricing);
      expect(e.total).toBeCloseTo((e.grams / 1000) * g.perKg + e.hours * g.perHour, 8);
    }
  });

  it('les prix augmentent avec la taille des pièces', () => {
    const totals = priceGrid().examples.map((e) => e.total);
    expect(totals).toEqual([...totals].sort((a, b) => a - b));
  });

  it('tolère des tarifs absents ou partiels (anciennes données Firestore)', () => {
    expect(priceGrid(null).perKg).toBe(25);
    expect(priceGrid({ margin: 0.1 }).perKg).toBeCloseTo(27.5, 8);
  });
});
