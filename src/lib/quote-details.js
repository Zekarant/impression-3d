import { materialName } from '../constants/materials.js';
import { formatDuration } from './utils.js';

const formatWeight = weight => `${weight.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} g`;

export const canDownloadQuote = quote => quote?.source === 'quote' && Number.isFinite(quote.total) && quote.total >= 0;

export function quoteMeasures(quote) {
  return {
    weight: Number.isFinite(quote?.grams) && quote.grams > 0 ? formatWeight(quote.grams) : null,
    duration: Number.isFinite(quote?.hours) && quote.hours > 0 ? formatDuration(quote.hours * 3600000) : null,
  };
}

export function quotePriceLines(quote) {
  const { weight, duration } = quoteMeasures(quote);
  const breakdown = quote?.breakdown;
  const promotion = quote?.promotion;
  const lines = [];
  if (breakdown) {
    if (breakdown.filaments?.length) {
      for (const row of breakdown.filaments) {
        lines.push({
          label: [row.label, materialName(row.material), formatWeight(row.grams)].filter(Boolean).join(' · '),
          amount: row.cost,
          hex: row.hex,
        });
      }
    } else if (weight) lines.push({ label: `Filament · ${weight}`, amount: breakdown.filamentCost });
    if (duration) lines.push({ label: `Temps machine · ${duration}`, amount: breakdown.machineCost });
  } else if (promotion) {
    lines.push({ label: 'Forfait avant remise', amount: promotion.originalTotal });
  }
  if (promotion) lines.push({ label: promotion.label, amount: -promotion.discount });
  if (Number.isFinite(breakdown?.adjustment) && breakdown.adjustment !== 0) {
    lines.push({ label: 'Ajustement du propriétaire', amount: breakdown.adjustment, signed: true });
  }
  return lines;
}

export function quoteGcodeLines(detail, hideFilaments = false) {
  if (!detail) return [];
  const { perFilament, filamentColors, grams, purgeGrams, purgeEstimated } = detail;
  const filaments = hideFilaments ? [] : Array.isArray(perFilament) ? perFilament : filamentColors?.length === 1 ? [grams] : [];
  const lines = filaments.flatMap((weight, i) => Number.isFinite(weight) && weight > 0 ? [{
    label: `Filament ${i + 1}`,
    value: formatWeight(weight),
    hex: /^#[0-9a-f]{6}$/i.test(filamentColors?.[i]) ? filamentColors[i] : null,
  }] : []);
  if (Number.isFinite(purgeGrams)) lines.push({
    label: purgeEstimated ? 'Purge estimée' : 'Purge indiquée par le slicer',
    value: formatWeight(purgeGrams),
  });
  return lines;
}
