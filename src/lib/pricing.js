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

// `density` (optionnel) surcharge la densité par défaut : permet d'utiliser la
// densité réelle du matériau choisi (PLA, PETG, TPU…) pour affiner le poids.
export function estimatePrice({ volumeCm3, quantity = 1, density }, pricing = DEFAULT_PRICING) {
  if (!volumeCm3 || volumeCm3 <= 0) return null;
  const p = { ...DEFAULT_PRICING, ...pricing };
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
    total: total * quantity,
    pricing: p,
  };
}

// Estimation à partir de données RÉELLES du slicer (G-code) : poids de filament
// et durée d'impression connus, donc pas d'approximation par le volume.
// `grams` et `hours` valent pour UN exemplaire ; `quantity` les multiplie.
export function estimatePriceFromPrint({ grams, hours, quantity = 1 }, pricing = DEFAULT_PRICING) {
  if (!(grams > 0) && !(hours > 0)) return null;
  const p = { ...DEFAULT_PRICING, ...pricing };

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
    total: total * quantity,
    pricing: p,
    source: 'gcode',
  };
}
