import { officialQuote, printEstimate } from './quote-order.js';
// Logique pure autour du stock de bobines : alerte de stock bas, suggestion de
// la bobine correspondant à une couleur demandée, et lignes de consommation
// proposées quand le propriétaire termine une impression.

import { materialName } from '../constants/materials';
import { filamentHex, gcodeFilaments } from './quote-filaments';

export const LOW_STOCK_RATIO = 0.12; // alerte si remaining/total < 12 %
export const LOW_STOCK_ABS = 80;     // ou si remaining < 80 g

export const isLow = (s) =>
  s.remainingGrams <= LOW_STOCK_ABS ||
  (s.totalGrams > 0 && s.remainingGrams / s.totalGrams < LOW_STOCK_RATIO);

const round1 = (n) => Math.round(n * 10) / 10;

export function combineSpoolStock(spools, incoming) {
  const color = incoming.colorHex?.toLowerCase();
  const current = color && spools.find(spool =>
    spool.material === incoming.material && spool.colorHex?.toLowerCase() === color);
  if (!current) return incoming;

  return {
    ...current,
    totalGrams: round1((current.totalGrams ?? current.remainingGrams) + (incoming.totalGrams ?? incoming.remainingGrams)),
    remainingGrams: round1(current.remainingGrams + incoming.remainingGrams),
  };
}

// Projection publique sans noms de bobines, quantités, ni identifiants.
// null signifie qu'aucune bobine n'a été renseignée.
export function availableSpoolColors(spools) {
  if (!spools.length) return null;
  const colors = new Map();
  for (const { material, colorHex, remainingGrams } of spools) {
    if (!(remainingGrams > 0) || !materialName(material) || !/^#[0-9a-f]{6}$/i.test(colorHex)) continue;
    if (!colors.has(material)) colors.set(material, new Set());
    colors.get(material).add(colorHex.toLowerCase());
  }
  return Object.fromEntries([...colors.keys()].sort().map(material => [
    material, [...colors.get(material)].sort(),
  ]));
}

const hexToRgb = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const colorDistance = (a, b) => {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  if (!ra || !rb) return Infinity;
  return Math.hypot(ra[0] - rb[0], ra[1] - rb[1], ra[2] - rb[2]);
};

// Distance RGB max pour considérer qu'une bobine « correspond » à la couleur
// demandée (les couleurs des presets sont assez espacées pour ce seuil).
const MATCH_THRESHOLD = 70;

// Id de la bobine la plus proche de `hex` (en privilégiant le même matériau),
// ou '' si rien ne correspond (ex. « Au choix » ou aucune bobine de cette couleur).
export function suggestSpool(spools, hex, material, { planning = false } = {}) {
  if (!hex) return '';
  let best = null;
  for (const s of spools) {
    const otherMaterial = material && s.material !== material;
    if (planning && otherMaterial) continue;
    if (!planning && s.remainingGrams <= 0) continue;
    const d = colorDistance(hex, s.colorHex);
    if (d > MATCH_THRESHOLD) continue;
    // Matériau différent : pénalité, sans exclure (le PLA noir peut dépanner).
    const score = d + (otherMaterial ? 1000 : 0);
    if (!best || score < best.score || (planning && score === best.score && s.remainingGrams > best.remainingGrams)) {
      best = { id: s.id, score, remainingGrams: s.remainingGrams };
    }
  }
  return best?.id || '';
}

const comparableName = name => typeof name === 'string' ? name.trim().normalize('NFC').toLowerCase() : '';

function quotedFilaments(quote, colors) {
  const saved = quote?.breakdown?.filaments;
  if (Array.isArray(saved)) {
    const lines = saved.filter(line => Number.isFinite(line?.grams) && line.grams > 0);
    if (lines.length) return lines;
  }

  // Les anciens devis pouvaient garder les grammes du G-code sans lignes de prix.
  const lines = gcodeFilaments(quote?.gcode);
  if (!lines.length || !Number.isFinite(quote.grams)) return [];
  const remaining = quote.grams - lines.reduce((sum, line) => sum + line.grams, 0);
  if (remaining < -0.02) return [];
  const canMatchOrder = lines.length === colors.length;
  return [
    ...lines.map((line, index) => {
      const color = colors.find(item => line.hex && filamentHex(item?.hex) === line.hex) ??
        (!line.hex && canMatchOrder ? colors[index] : null);
      return { ...line, label: color?.name, hex: line.hex ?? color?.hex };
    }),
    ...(remaining > 0.02 ? [{ grams: remaining, unassigned: true }] : []),
  ];
}

function quoteUsageRows(lines, colors, spools, defaultMaterial, planning) {
  return lines.map((line, index) => {
    const name = comparableName(line.label);
    const requestColor = name && colors.find(color => comparableName(color?.name) === name);
    const material = line.material || defaultMaterial || null;
    const hex = filamentHex(line.hex) ?? filamentHex(requestColor?.hex);
    const available = spools.filter(spool => !material || spool.material === material);
    const names = name && !hex ? available.filter(spool =>
      (planning || spool.remainingGrams > 0) && comparableName(spool.name) === name) : [];
    return {
      source: 'quote',
      unassigned: Boolean(line.unassigned),
      label: line.label || (line.unassigned ? 'Filament restant' : `Filament ${index + 1}`),
      hex,
      material,
      spoolId: line.unassigned ? '' : suggestSpool(available, hex, material, { planning }) || (names.length === 1 ? names[0].id : ''),
      grams: line.unassigned ? Number(line.grams.toFixed(6)) : line.grams,
    };
  });
}

// Les lignes du devis donnent les totaux de la demande entière. L’ancien
// `estimate.perFilament` de la demande reste une mesure par exemplaire.
export function buildUsageRows(req, spools, { fromQuote = true, planning = false } = {}) {
  const colors = req.colorType === 'multi' && req.colors?.length
    ? req.colors
    : [req.color || null];
  const quote = officialQuote(req);
  const estimate = printEstimate(req);
  if (fromQuote && quote) {
    const lines = quotedFilaments(quote, colors);
    if (lines.length) return quoteUsageRows(lines, colors, spools, req.material, planning);
  }
  const qty = req.quantity || 1;
  const per = estimate?.perFilament;
  const usePer = Array.isArray(per) && per.filter((g) => g > 0).length === colors.length
    ? per.filter((g) => g > 0)
    : null;

  return colors.map((c, i) => {
    let grams = '';
    if (usePer) grams = usePer[i] * qty;
    else if (colors.length === 1 && estimate?.grams > 0) grams = Number(estimate.grams);
    if (!planning && grams !== '') grams = round1(grams);
    return {
      label: c?.name || 'Au choix',
      hex: c?.hex || null,
      spoolId: suggestSpool(spools, c?.hex, req.material, { planning }),
      grams,
    };
  });
}

// Regroupe les lignes validées par bobine et calcule ce qui est réellement
// retiré du stock (jamais en dessous de 0). Renvoie :
//   { patches: [{ id, remainingGrams }], used: [{ spoolId, spoolName, grams }] }
// `used` est stocké dans la demande pour pouvoir restituer le filament si on
// la remet en file.
export function usageBySpool(rows) {
  const wanted = new Map();
  for (const r of rows) {
    const g = Number(r.grams);
    if (!r.spoolId || !(g > 0)) continue;
    wanted.set(r.spoolId, (wanted.get(r.spoolId) || 0) + g);
  }
  return wanted;
}

const RESERVING = ['quoted', 'accepted', 'printing'];
const roundForecast = grams => Math.round(grams * 100) / 100;
const stockWeightFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
export const formatStockGrams = grams => `${stockWeightFormat.format(grams)} g`;

function plannedUsage(request, spools) {
  const rows = buildUsageRows(request, spools, { planning: true })
    .filter(row => Number.isFinite(row.grams) && row.grams > 0);
  const total = rows.reduce((sum, row) => sum + row.grams, 0);
  const estimate = printEstimate(request)?.grams;
  const remaining = Number.isFinite(estimate) ? Math.max(0, estimate - total) : 0;
  return { rows, weight: total + remaining, remaining };
}

// Les devis envoyés restent pris en compte jusqu’à leur acceptation, leur
// annulation ou leur remplacement. Le stock réel est décompté à la clôture.
export function buildStockForecast(spools, requests = [], excludeId = null) {
  const planned = new Map();
  let unassigned = 0;
  let withoutWeight = 0;
  for (const request of requests) {
    if (request.id === excludeId || !RESERVING.includes(request.status) || request.filamentUsed?.length) continue;
    const { rows, weight, remaining } = plannedUsage(request, spools);
    if (weight === 0) withoutWeight++;
    unassigned += remaining;
    for (const row of rows) {
      if (row.spoolId) planned.set(row.spoolId, (planned.get(row.spoolId) || 0) + row.grams);
      else unassigned += row.grams;
    }
  }
  const bySpool = new Map(spools.map(spool => {
    const onHand = roundForecast(spool.remainingGrams);
    const expected = roundForecast(planned.get(spool.id) || 0);
    return [spool.id, {
      onHand,
      planned: expected,
      available: roundForecast(Math.max(0, onHand - expected)),
      shortage: roundForecast(Math.max(0, expected - onHand)),
    }];
  }));
  return { bySpool, unassigned: roundForecast(unassigned), withoutWeight };
}

export function quoteStockWarnings(request, quote, spools, requests = [], forecast) {
  if (!spools.length || !quote) return [];
  const { bySpool } = forecast ?? buildStockForecast(spools, requests, request.id);
  const { rows, remaining } = plannedUsage({ ...request, quote }, spools);
  const wanted = usageBySpool(rows);
  const warnings = [];
  for (const spool of spools) {
    const needed = roundForecast(wanted.get(spool.id) || 0);
    const available = bySpool.get(spool.id)?.available ?? 0;
    if (needed > available) warnings.push({ kind: 'short', spoolName: spool.name, needed, available });
  }
  let unassigned = remaining;
  for (const row of rows) {
    if (row.spoolId) continue;
    if (row.hex) warnings.push({ kind: 'missing', label: row.label });
    else unassigned += row.grams;
  }
  if (roundForecast(unassigned) > 0) warnings.push({ kind: 'unassigned', grams: roundForecast(unassigned) });
  return warnings;
}

export function computeDeductions(rows, spools) {
  const patches = [];
  const used = [];
  for (const [id, grams] of usageBySpool(rows)) {
    const spool = spools.find((s) => s.id === id);
    if (!spool) continue;
    const deducted = round1(Math.min(grams, spool.remainingGrams));
    patches.push({ id, remainingGrams: round1(Math.max(0, spool.remainingGrams - deducted)) });
    used.push({ spoolId: id, spoolName: spool.name, grams: deducted });
  }
  return { patches, used };
}

// Inverse : filament à restituer quand on annule une impression terminée.
export function computeRefunds(used, spools) {
  return (used || [])
    .map((u) => {
      const spool = spools.find((s) => s.id === u.spoolId);
      return spool
        ? { id: u.spoolId, remainingGrams: round1(Math.min(spool.totalGrams || Infinity, spool.remainingGrams + u.grams)) }
        : null;
    })
    .filter(Boolean);
}

// Texte court de la consommation enregistrée sur une demande terminée :
// "20 g · PLA noir" ou "20 g · PLA noir + 5,5 g · PLA rouge". '' si rien.
export function formatFilamentUsed(used) {
  if (!used?.length) return '';
  return used
    .map((u) => `${String(round1(u.grams)).replace('.', ',')} g · ${u.spoolName || 'bobine'}`)
    .join(' + ');
}

export const totalFilamentGrams = (used) =>
  round1((used || []).reduce((sum, u) => sum + (Number(u.grams) || 0), 0));
