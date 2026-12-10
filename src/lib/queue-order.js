// Firestore permits at most 20 rule document reads per atomic write. Each
// changed rank needs one lookup to validate its public projection.
const MAX_RANK_UPDATES = 20;
const MAX_ORDER = Number.MAX_SAFE_INTEGER;

export function queueOrder(order) {
  return Number.isFinite(order) && Math.abs(order) <= MAX_ORDER ? order : 0;
}

export function compareQueueOrder(a, b) {
  return queueOrder(a.order) - queueOrder(b.order) || (a.id < b.id ? -1 : Number(a.id > b.id));
}

export function queueChangedError() {
  const error = new Error('La file a changé. Réessaie le déplacement.');
  error.code = 'queue-changed';
  return error;
}

export function planQueueMove(requests, id, targetId, side) {
  if (id === targetId) return null;
  const ordered = requests.filter(r => r.status === 'accepted').sort(compareQueueOrder);
  const from = ordered.findIndex(r => r.id === id);
  if (from === -1) throw queueChangedError();
  const [moved] = ordered.splice(from, 1);
  const target = ordered.findIndex(r => r.id === targetId);
  if (target === -1) throw queueChangedError();
  const to = side === 'after' ? target + 1 : target;
  if (from === to) return null;
  ordered.splice(to, 0, moved);

  // Normally only the moved request needs a new rank. If surrounding ranks
  // are equal or too close for a midpoint, spread just the surrounding cards.
  let first = to;
  let last = to;
  while (last - first < MAX_RANK_UPDATES) {
    const before = ordered[first - 1];
    const after = ordered[last + 1];
    const count = last - first + 1;
    const lower = before ? queueOrder(before.order) : Math.max(-MAX_ORDER, queueOrder(after?.order) - count - 1);
    const upper = after ? queueOrder(after.order) : Math.min(MAX_ORDER, lower + count + 1);
    const step = (upper - lower) / (count + 1);
    const changed = ordered.slice(first, last + 1);
    const updates = changed.map((request, index) => ({ id: request.id, order: lower + step * (index + 1) }));
    if (updates.every(({ order }, index) => order > (updates[index - 1]?.order ?? lower) && order < upper)) {
      const expected = [...changed, before, after].filter(Boolean).map(request => ({
        id: request.id, order: queueOrder(request.order),
      }));
      return { updates, expected };
    }

    if (count === MAX_RANK_UPDATES || (!before && !after)) break;
    if (before) first--;
    if (after && last - first + 1 < MAX_RANK_UPDATES) last++;
  }
  const error = new Error('Ces positions sont trop rapprochées. Essaie de déposer la pièce un peu plus haut ou plus bas.');
  error.code = 'queue-order-full';
  throw error;
}

export function assertQueueMoveRequest(current, expected) {
  if (current?.status !== 'accepted' || queueOrder(current.order) !== expected.order) throw queueChangedError();
}
