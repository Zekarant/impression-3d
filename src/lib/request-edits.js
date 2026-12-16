import { printedQuantity } from './batch-progress.js';
import { officialQuote } from './quote-order.js';

export const MAX_REQUEST_QUANTITY = 1000;
export const MAX_REQUEST_FILE_BYTES = 10 * 1024 * 1024;
const EDITABLE_STATUSES = ['pending', 'quoted', 'accepted'];
const PRICE_FIELDS = ['file', 'link', 'quantity', 'colorType', 'colors'];
const EDITABLE_FIELDS = [...PRICE_FIELDS, 'color'];

export const canEditRequest = (status) => EDITABLE_STATUSES.includes(status);
export const needsNewQuote = (changes) => PRICE_FIELDS.some(key => Object.hasOwn(changes, key));

const sameColor = (first, second) =>
  (first?.hex ?? null) === (second?.hex ?? null) && (first?.name ?? null) === (second?.name ?? null);

export function requestChanges(original, draft) {
  const changes = {};
  const link = draft.link.trim();
  if (link !== (original.link ?? '')) changes.link = link;
  if (draft.file !== (original.file ?? null)) changes.file = draft.file;
  if (draft.quantity !== (original.quantity ?? 1)) changes.quantity = draft.quantity;
  if (draft.colorType !== (original.colorType ?? 'mono')) changes.colorType = draft.colorType;

  if (draft.colorType === 'mono') {
    if (!sameColor(draft.color, original.color)) changes.color = draft.color;
    if (original.colors?.length) changes.colors = [];
  } else {
    if (original.color != null) changes.color = null;
    const previous = original.colors ?? [];
    if (draft.colors.length !== previous.length || draft.colors.some((color, i) => !sameColor(color, previous[i]))) {
      changes.colors = draft.colors;
    }
  }
  return changes;
}

export function assertRequestVersion(current, expected) {
  if (expected && (current.status !== expected.status ||
      (current.editVersion ?? 0) !== (expected.editVersion ?? 0) ||
      (current.printStartedAt ?? null) !== (expected.printStartedAt ?? null) ||
      (current.quotedAt ?? null) !== (expected.quotedAt ?? null) ||
      (officialQuote(current)?.total ?? null) !== (officialQuote(expected)?.total ?? null))) {
    const error = new Error('La demande a changé. Rouvre-la pour voir sa dernière version.');
    error.code = 'request-changed';
    throw error;
  }
}

export function requestEditPatch(current, expected, changes) {
  assertRequestVersion(current, expected);
  if (!canEditRequest(current.status) || printedQuantity(current) > 0) {
    throw new Error('Cette demande ne peut plus être modifiée.');
  }
  const patch = Object.fromEntries(EDITABLE_FIELDS.filter(key => Object.hasOwn(changes, key)).map(key => [key, changes[key]]));
  if (!Object.keys(patch).length) return {};
  return {
    ...patch,
    editVersion: (current.editVersion ?? 0) + 1,
    ...(needsNewQuote(patch) ? { status: 'pending', estimate: null, quotedAt: null, volumeCm3: null,
      ...(Object.hasOwn(current, 'quote') && { quote: null }),
      ...(current.quoteAcceptance != null && { quoteAcceptance: null }) } : {}),
  };
}
