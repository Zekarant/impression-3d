import { materialName } from '../constants/materials.js';
import { modelRight, rightsValue } from '../constants/model-rights.js';
import { buildQuote } from './pricing.js';
import { formatPickupDate, officialQuote, printEstimate, quoteSubmissionPatch } from './quote-order.js';
import { MAX_REQUEST_QUANTITY } from './request-edits.js';
import { buildTerms, sellerNotice, termsText } from './terms.js';

const amount = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
const filamentWeights = values => Array.isArray(values) && values.length <= 16
  && values.every(value => value === null || amount(value, 1_000_000)) ? values : null;
const color = value => typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value) ? value : null;

function quoteError(code) {
  return Object.assign(new Error(code), { code });
}

export function prepareOfficialQuote({ request, expected, draft, pricing, seller, now }) {
  if (request.retentionCleanup || request.detailsPurgedAt || request.printedQuantity > 0
    || !['pending', 'quoted'].includes(request.status)
    || request.status !== expected?.status
    || (request.editVersion ?? 0) !== expected.editVersion
    || (request.quotedAt ?? null) !== expected.quotedAt) {
    throw quoteError('request-changed');
  }

  const quantity = request.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_REQUEST_QUANTITY) {
    throw quoteError('invalid-quantity');
  }

  if (draft === null) return quoteSubmissionPatch(null, now);
  if (!draft || !amount(draft.grams, 1_000_000) || !amount(draft.hours, 10_000)
    || (draft.override !== null && !amount(draft.override, 1_000_000))
    || !amount(draft.previewTotal, 1_000_000) || !Array.isArray(draft.filaments) || draft.filaments.length > 16) {
    throw quoteError('invalid-quote');
  }

  const filaments = draft.filaments.map(row => {
    if (!row || !amount(row.grams, draft.grams) || typeof row.label !== 'string' || row.label.length > 100) {
      throw quoteError('invalid-quote');
    }
    return { label: row.label, grams: row.grams, hex: color(row.hex), material: materialName(row.material) ? row.material : null };
  });

  const print = draft.imported;
  const imported = print && amount(print.grams, 1_000_000) ? {
    grams: print.grams,
    perFilament: filamentWeights(print.perFilament),
    filamentColors: Array.isArray(print.filamentColors) && print.filamentColors.length <= 16 ? print.filamentColors.map(color) : null,
    purgeGrams: amount(print.purgeGrams, 1_000_000) ? print.purgeGrams : null,
    purgeEstimated: print.purgeEstimated === true,
  } : null;
  const previous = printEstimate(request);
  const quote = buildQuote({
    grams: draft.grams, hours: draft.hours, total: draft.override, material: request.material,
    imported, quantity, filaments, now,
  }, pricing, { grams: previous?.grams, perFilament: filamentWeights(previous?.perFilament), gcode: officialQuote(request)?.gcode ?? null });
  if (!quote || !amount(quote.total, 1_000_000)) throw quoteError('invalid-quote');
  if (quote.total !== draft.previewTotal) throw quoteError('quote-price-changed');

  const rights = rightsValue(draft.rightsStatus, typeof draft.credit === 'string' ? draft.credit : '');
  if (rights) quote.rights = rights;
  if (quote.total > 0) {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(now);
    if (!formatPickupDate(draft.pickupBy) || draft.pickupBy < today || !modelRight(draft.rightsStatus)?.sellable) {
      throw quoteError('invalid-quote');
    }
    quote.order = { pickupBy: draft.pickupBy, seller: sellerNotice(seller), terms: termsText(buildTerms(seller)) };
  }

  return quoteSubmissionPatch(quote, Math.max(now, (request.quotedAt ?? 0) + 1));
}
