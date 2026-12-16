import { configuredPromotions, priceAfterPromotion } from './promotions.js';

// Estimation simple du prix d'une pièce imprimée.
//
// Entrées admin (paramètres) :
//   - filamentPricePerKg : prix du kg de filament (€)
//   - machineHourlyRate  : tarif horaire machine (€/h, couvre élec + amortissement)
//   - defaultInfill      : taux de remplissage moyen (0..1), défaut 0.20
//   - defaultDensity     : densité du filament (g/cm³), défaut 1.24 (PLA)
//   - speedCm3PerHour    : débit estimé (cm³ imprimés par heure), défaut 12
//   - margin             : marge appliquée (0..1), défaut 0
//
// Entrées pièce :
//   - volumeCm3 : volume brut de la pièce (cm³), idéalement parsé depuis le STL
//   - quantity  : nombre d'exemplaires
//
// Tout est volontairement linéaire et transparent : l'utilisateur voit le détail.

export const DEFAULT_PRICING = {
  filamentPricePerKg: 25,
  machineHourlyRate: 1.5,
  defaultInfill: 0.20,
  defaultDensity: 1.24,
  speedCm3PerHour: 12,
  margin: 0,
};

function pricingForMaterial(pricing, material) {
  const rates = pricing?.filamentPricesByMaterial;
  const rate = rates && Object.hasOwn(rates, material) ? rates[material] : undefined;
  return {
    ...DEFAULT_PRICING,
    ...pricing,
    ...(Number.isFinite(rate) && rate >= 0 ? { filamentPricePerKg: rate } : {}),
  };
}

export function filamentRate(pricing, material) {
  const p = pricingForMaterial(pricing, material);
  return p.filamentPricePerKg * (1 + (p.margin || 0));
}

// `density` (optionnel) surcharge la densité par défaut : permet d'utiliser la
// densité réelle du matériau choisi (PLA, PETG, TPU…) pour affiner le poids.
export function estimatePrice({ volumeCm3, quantity = 1, density, material, now }, pricing = DEFAULT_PRICING) {
  if (!volumeCm3 || volumeCm3 <= 0) return null;
  const p = pricingForMaterial(pricing, material);
  const effectiveDensity = density || p.defaultDensity;

  // Volume effectif = volume coque + volume rempli
  // Approximation : la coque pèse ~30% du volume plein, le reste est multiplié par l'infill
  const shellFraction = 0.30;
  const effectiveVolume = volumeCm3 * (shellFraction + (1 - shellFraction) * p.defaultInfill);

  const grams = effectiveVolume * effectiveDensity;
  const hours = volumeCm3 / Math.max(1, p.speedCm3PerHour);

  const filamentCost = (grams / 1000) * p.filamentPricePerKg;
  const machineCost = hours * p.machineHourlyRate;
  const subtotal = filamentCost + machineCost;
  const total = subtotal * (1 + (p.margin || 0));

  return {
    grams: grams * quantity,
    hours: hours * quantity,
    filamentCost: filamentCost * quantity,
    machineCost: machineCost * quantity,
    subtotal: subtotal * quantity,
    ...priceAfterPromotion(total * quantity, quantity, configuredPromotions(pricing), now),
    pricing: p,
  };
}

// Estimation à partir de données RÉELLES du slicer (G-code) : poids de filament
// et durée d'impression connus, donc pas d'approximation par le volume.
// `grams` et `hours` valent pour UN exemplaire ; `quantity` les multiplie.
// `source` : 'gcode' (lu dans le fichier) ou 'manual' (saisi par le demandeur,
// par ex. recopié depuis la page MakerWorld).
export function estimatePriceFromPrint({ grams, hours, quantity = 1, source = 'gcode', material, now }, pricing = DEFAULT_PRICING) {
  if (!(grams > 0) && !(hours > 0)) return null;
  const p = pricingForMaterial(pricing, material);

  const filamentCost = ((grams || 0) / 1000) * p.filamentPricePerKg;
  const machineCost = (hours || 0) * p.machineHourlyRate;
  const subtotal = filamentCost + machineCost;
  const total = subtotal * (1 + (p.margin || 0));

  return {
    grams: (grams || 0) * quantity,
    hours: (hours || 0) * quantity,
    filamentCost: filamentCost * quantity,
    machineCost: machineCost * quantity,
    subtotal: subtotal * quantity,
    ...priceAfterPromotion(total * quantity, quantity, configuredPromotions(pricing), now),
    pricing: p,
    source,
  };
}

// Exemples affichés dans la grille tarifaire publique.
const GRID_EXAMPLES = [
  { label: 'Petite pièce', hint: 'clip, porte-clé, cale', grams: 10, hours: 1 },
  { label: 'Pièce moyenne', hint: 'support, boîtier, engrenage', grams: 50, hours: 3 },
  { label: 'Grande pièce', hint: 'étui, pièce d\'assemblage', grams: 150, hours: 8 },
  { label: 'Très grande pièce', hint: 'plateau presque plein', grams: 400, hours: 20 },
];

// Données de la grille tarifaire, MARGE INCLUSE : les tarifs affichés sont ceux
// réellement appliqués, pas un prix de revient.
export function priceGrid(pricing = DEFAULT_PRICING, material, quantity = 1, now = Date.now()) {
  const p = pricingForMaterial(pricing, material);
  const k = 1 + (p.margin || 0);
  const perKg = p.filamentPricePerKg * k;
  const perHour = p.machineHourlyRate * k;
  const offers = configuredPromotions(p);
  return {
    perKg,
    perHour,
    filamentPrice: priceAfterPromotion(perKg, quantity, offers, now),
    machinePrice: priceAfterPromotion(perHour, quantity, offers, now),
    examples: GRID_EXAMPLES.map(e => {
      const { grams, hours, total, promotion } = estimatePriceFromPrint({ grams: e.grams, hours: e.hours, quantity, source: 'manual', now }, p);
      return { ...e, grams, hours, total, ...(promotion && { promotion }) };
    }),
  };
}

const round2 = (n) => Math.round(n * 100) / 100;

function quoteGcode(imported, grams, previous) {
  if (!(imported?.grams > 0)) return previous?.grams === grams ? previous.gcode : null;
  if (round2(imported.grams) !== grams ||
      !(imported.perFilament || imported.filamentColors || Number.isFinite(imported.purgeGrams))) return null;
  return {
    grams: imported.grams,
    perFilament: imported.perFilament ?? null,
    filamentColors: imported.filamentColors ?? null,
    purgeGrams: imported.purgeGrams ?? null,
    purgeEstimated: Boolean(imported.purgeEstimated),
  };
}

// Devis établi par le propriétaire à la validation d'une demande.
// `grams` / `hours` : totaux pour TOUTES les pièces de la demande (quantité incluse),
// lus dans son slicer. `total` (optionnel) : prix final imposé, qui remplace le
// calcul (geste commercial, forfait…). `previous` : l'estimation déjà présente
// (saisie par le demandeur ou lue du G-code), dont on conserve le détail par
// filament seulement si le poids n'a pas changé.
// Renvoie null s'il n'y a ni poids/durée ni prix imposé.
export function buildQuote({ grams, hours, total, material, imported, quantity = 1, filaments = [], now }, pricing = DEFAULT_PRICING, previous = null) {
  const weight = Number(grams);
  const duration = Number(hours);
  const g = Number.isFinite(weight) && weight > 0 ? weight : 0;
  const h = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const forced = total !== '' && total !== null && total !== undefined && Number.isFinite(Number(total)) && Number(total) >= 0
    ? round2(Number(total))
    : null;

  const base = estimatePriceFromPrint({ grams: g, hours: h, source: 'quote', material }, { ...pricing, promotions: [] });
  if (!base && forced === null) return null;

  const assigned = filaments.filter(row => Number.isFinite(row.grams) && row.grams > 0);
  const remaining = g - assigned.reduce((sum, row) => sum + row.grams, 0);
  if (remaining < -0.000001) return null;
  const machine = h * (base?.pricing.machineHourlyRate ?? 0) * (1 + (base?.pricing.margin || 0));
  const filamentBase = Math.max(0, remaining) / 1000 * filamentRate(pricing, material);
  let running = 0;
  const lines = [...assigned, ...(assigned.length && remaining > 0.000001
    ? [{ label: 'Filament restant', hex: null, grams: remaining, material: material ?? null, unassigned: true }] : [])].map(row => {
    const before = round2(running);
    running += row.grams / 1000 * filamentRate(pricing, row.material ?? material);
    return { label: row.label, hex: row.hex ?? null, material: row.material ?? null, grams: row.grams,
      ...(row.unassigned && { unassigned: true }), cost: round2(round2(running) - before) };
  });
  const rawFilament = lines.length ? running : filamentBase;
  const computed = round2(rawFilament + machine);
  const discounted = priceAfterPromotion(base ? computed : forced, quantity, configuredPromotions(pricing), now);
  const finalTotal = base ? forced ?? discounted.total : discounted.total;
  const matchesPrevious = Math.abs((previous?.grams || 0) - g) < 0.05;
  const keepPerFilament = !(imported?.grams > 0) && matchesPrevious && previous?.perFilament;
  const gcode = quoteGcode(imported, g, previous);
  const filamentCost = round2(rawFilament);

  return {
    total: finalTotal,
    grams: g,
    hours: h,
    source: 'quote',
    perFilament: keepPerFilament ? previous.perFilament : null,
    ...(gcode && { gcode }),
    ...(discounted.promotion && { promotion: discounted.promotion }),
    breakdown: base ? {
      filamentCost,
      machineCost: round2(computed - filamentCost),
      adjustment: round2(finalTotal - discounted.total),
      ...(lines.length && { filaments: lines }),
    } : null,
    // Vrai si le propriétaire a modifié le prix calculé.
    adjusted: forced !== null && (!base || forced !== discounted.total),
  };
}
