import { describe, it, expect } from 'vitest';
import { estimatePrice, estimatePriceFromPrint, priceGrid, buildQuote, DEFAULT_PRICING } from './pricing';

describe('tarifs par matériau', () => {
  const pricing = { filamentPricePerKg: 20, filamentPricesByMaterial: { petg: 40, tpu: 0 }, margin: 0.1 };

  it('emploie le même tarif dans les estimations, le devis et les exemples', () => {
    const example = priceGrid(pricing, 'petg').examples[1];
    const input = { grams: example.grams, hours: example.hours, material: 'petg' };
    expect(priceGrid(pricing, 'petg').perKg).toBe(44);
    expect(estimatePriceFromPrint(input, pricing).total).toBeCloseTo(example.total);
    expect(buildQuote(input, pricing)).toMatchObject({
      total: 7.15, breakdown: { filamentCost: 2.2, machineCost: 4.95 },
    });
    const stl = estimatePrice({ volumeCm3: 100, material: 'petg', density: 1.27 }, pricing);
    expect(stl.filamentCost).toBeCloseTo(stl.grams * 0.04);
  });

  it('conserve le tarif général pour les anciens réglages et accepte une surcharge à zéro', () => {
    expect(priceGrid(pricing, 'pla').perKg).toBe(22);
    expect(priceGrid(pricing, 'tpu').perKg).toBe(0);
    expect(priceGrid({ filamentPricePerKg: 25 }, 'petg').perKg).toBe(25);
  });
});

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

describe('buildQuote (devis du propriétaire)', () => {
  it('garde les mesures du G-code pour la totalité du devis sans refacturer la purge', () => {
    const imported = { grams: 50, perFilament: [30, 20], filamentColors: ['#ea580c', '#1a1a1a'], purgeGrams: 6 };
    const quote = buildQuote({ grams: 50, hours: 3, imported }, undefined, { grams: 50, perFilament: [20, 5] });
    expect(quote).toMatchObject({ total: 5.75, grams: 50, perFilament: null, gcode: imported });
    expect(buildQuote({ grams: 50, hours: 4 }, undefined, quote).gcode).toMatchObject(imported);
    expect(buildQuote({ grams: 51, hours: 3, imported }).gcode).toBeUndefined();
  });
  it('conserve le détail avec marge et ajuste les centimes au total du devis', () => {
    const quote = buildQuote({ grams: 1, hours: 0.01, total: 0.02 }, { margin: 0.1 });
    expect(quote.breakdown).toEqual({ filamentCost: 0.03, machineCost: 0.01, adjustment: -0.02 });
    const { filamentCost, machineCost, adjustment } = quote.breakdown;
    expect(filamentCost + machineCost + adjustment).toBeCloseTo(quote.total);
  });

  it('conserve un forfait sans inventer de ventilation', () => {
    const quote = buildQuote({ total: 12 });
    expect(quote).toMatchObject({ total: 12, breakdown: null });
  });
  it('calcule le prix depuis poids et durée avec les tarifs', () => {
    // 100 g × 25 €/kg = 2,50 € ; 2 h × 1,5 €/h = 3 € → 5,50 €
    expect(buildQuote({ grams: 100, hours: 2 })).toMatchObject({
      total: 5.5, grams: 100, hours: 2, source: 'quote', adjusted: false,
    });
  });

  it('applique la marge', () => {
    expect(buildQuote({ grams: 100, hours: 2 }, { margin: 0.1 }).total).toBeCloseTo(6.05, 8);
  });

  it('un prix imposé remplace le calcul et est signalé comme ajusté', () => {
    const q = buildQuote({ grams: 100, hours: 2, total: '4' });
    expect(q.total).toBe(4);
    expect(q.adjusted).toBe(true);
  });

  it('un prix imposé égal au calcul n\'est pas « ajusté »', () => {
    expect(buildQuote({ grams: 100, hours: 2, total: 5.5 }).adjusted).toBe(false);
  });

  it('accepte un forfait sans poids ni durée', () => {
    expect(buildQuote({ grams: '', hours: '', total: 12 })).toMatchObject({ total: 12, grams: 0, hours: 0 });
    expect(buildQuote({ grams: 0, hours: 0, total: 0 }).total).toBe(0); // gratuit
  });

  it('renvoie null sans aucune donnée', () => {
    expect(buildQuote({ grams: '', hours: '', total: '' })).toBeNull();
    expect(buildQuote({})).toBeNull();
  });

  it('ignore les valeurs négatives ou illisibles', () => {
    expect(buildQuote({ grams: -5, hours: 'abc', total: -3 })).toBeNull();
  });

  it('arrondit au centime', () => {
    expect(buildQuote({ grams: 45, hours: 2.5 }).total).toBe(4.88);
  });

  it('garde le détail par filament seulement si le poids est inchangé', () => {
    const previous = { grams: 30, perFilament: [20, 10] };
    expect(buildQuote({ grams: 30, hours: 2 }, undefined, previous).perFilament).toEqual([20, 10]);
    expect(buildQuote({ grams: 45, hours: 2 }, undefined, previous).perFilament).toBeNull();
    expect(buildQuote({ grams: 30, hours: 2 }, undefined, null).perFilament).toBeNull();
  });
});
