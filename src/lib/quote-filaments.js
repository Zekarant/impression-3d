import { printEstimate } from './quote-order.js';
import { DEFAULT_MATERIAL } from '../constants/materials';

export const MAX_QUOTE_FILAMENTS = 16;
const roundWeight = weight => Math.round(weight * 100) / 100;
export const filamentHex = value => /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value ?? '')
  ? value.slice(0, 7).toLowerCase() : null;

export function newQuoteFilament(material) {
  return { label: '', hex: null, material: material || DEFAULT_MATERIAL, grams: '' };
}

export function gcodeFilaments(stats) {
  if (!Array.isArray(stats?.perFilament)) return [];
  return stats.perFilament.flatMap((grams, index) => Number.isFinite(grams) && grams > 0 ? [{
    slot: index + 1,
    grams,
    hex: filamentHex(stats.filamentColors?.[index]),
    material: stats.filamentMaterials?.[index] ?? null,
  }] : []);
}

export function quoteFilamentDraft(request, stats) {
  const colors = request.colorType === 'multi' && Array.isArray(request.colors) ? request.colors : [request.color].filter(Boolean);
  const previous = printEstimate(request);
  const saved = previous?.breakdown?.filaments;
  let measurements = stats?.filaments ?? gcodeFilaments(stats);
  if (!stats) {
    if (Array.isArray(saved)) {
      const rows = saved.slice(0, MAX_QUOTE_FILAMENTS).filter(row => row && !row.unassigned && Number.isFinite(row.grams));
      if (rows.length) return rows.map(row => ({
        ...newQuoteFilament(request.material),
        label: typeof row.label === 'string' ? row.label.slice(0, 60) : '',
        hex: filamentHex(row.hex),
        material: typeof row.material === 'string' && row.material ? row.material : request.material || DEFAULT_MATERIAL,
        grams: String(row.grams),
      }));
    }
    measurements = gcodeFilaments(previous?.gcode);
    if (!measurements.length && previous?.source === 'gcode' && Array.isArray(previous.perFilament)) {
      measurements = gcodeFilaments({
        ...previous,
        perFilament: previous.perFilament?.map(weight => weight * (request.quantity ?? 1)),
      });
    }
  }
  if (!measurements.length) return colors.length > 1 ? colors.slice(0, MAX_QUOTE_FILAMENTS).map(color => ({
    ...newQuoteFilament(request.material), label: color?.name || '', hex: filamentHex(color?.hex),
  })) : [];
  if (measurements.length === 1 && colors.length <= 1) return [];

  const total = roundWeight(stats?.grams || previous?.grams || 0);
  const weightSum = measurements.reduce((sum, row) => sum + row.grams, 0);
  const cap = weightSum - total <= 0.02 ? total : Infinity;
  let accumulated = 0;
  return measurements.slice(0, MAX_QUOTE_FILAMENTS).map(({ grams, slot, hex, material }) => {
    const color = colors.find(color => hex && filamentHex(color?.hex) === hex) ?? (!hex ? colors[slot - 1] : null);
    const before = Math.min(cap, roundWeight(accumulated));
    accumulated += grams;
    // Les arrondis par filament peuvent dépasser le poids du slicer de quelques centièmes.
    const weight = Math.min(cap, roundWeight(accumulated)) - before;
    return {
      label: color?.name || `Filament ${slot}`,
      hex: hex ?? filamentHex(color?.hex),
      material: material || request.material || DEFAULT_MATERIAL,
      grams: String(roundWeight(Math.max(0, weight))),
    };
  });
}
