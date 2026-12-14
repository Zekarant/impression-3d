export function batchQuantity(request) {
  return Number.isInteger(request.quantity) && request.quantity > 1 ? request.quantity : 1;
}

export function printedQuantity(request) {
  return Number.isInteger(request.printedQuantity)
    ? Math.max(0, Math.min(batchQuantity(request), request.printedQuantity)) : 0;
}

const finishedBatch = status => status === 'completed' || status === 'picked_up';

export function batchCompletionPatch(request, status) {
  const quantity = batchQuantity(request);
  if (quantity === 1 || !status || status === request.status) return {};
  if (finishedBatch(status)) return { printedQuantity: quantity };
  if (finishedBatch(request.status) && printedQuantity(request) > 0) return { printedQuantity: 0 };
  return {};
}

export function assertBatchProgressVersion(current, expected) {
  const total = batchQuantity(current);
  const previousTotal = batchQuantity(expected);
  if (total === 1 && previousTotal === 1) return;
  if (total !== previousTotal
    || printedQuantity(current) !== printedQuantity(expected)
    || (current.lastStatusChangeId ?? null) !== (expected.lastStatusChangeId ?? null)) {
    const error = new Error('Le lot a changé. Vérifie le compteur avant de continuer.');
    error.code = 'request-changed';
    throw error;
  }
}

export function printedQuantityPatch(current, expected, quantity) {
  assertBatchProgressVersion(current, expected);
  if (current.status !== 'printing' || batchQuantity(current) === 1) {
    throw new Error('Le compteur est disponible pendant l’impression d’un lot.');
  }
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > batchQuantity(current)) {
    throw new RangeError(`Indique un nombre entier entre 0 et ${batchQuantity(current)}.`);
  }
  return quantity === printedQuantity(current) ? {} : { printedQuantity: quantity };
}
