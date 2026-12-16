export const PICKUP_METHOD = 'Remise en main propre';
export const PAYMENT_TIMING = 'Paiement lors de la remise de la pièce';

// Les devis historiques portent source: 'quote' dans estimate. Une estimation
// proposée par le demandeur reste indicative, quel que soit le statut.
export function officialQuote(request) {
  if (!request) return null;
  if (Object.hasOwn(request, 'quote')) return request.quote;
  return request.status !== 'pending' && request.estimate?.source === 'quote' ? request.estimate : null;
}

export function printEstimate(request) {
  const estimate = request?.estimate;
  return officialQuote(request) ?? (estimate?.source === 'quote' ? null : estimate ?? null);
}

export function quoteSubmissionPatch(quote, now) {
  const paid = quote?.total > 0;
  return {
    status: paid ? 'quoted' : 'accepted',
    quote: quote ?? null,
    quotedAt: paid ? now : null,
    quoteAcceptance: null,
  };
}

export function formatPickupDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date.toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
}

export function quoteAcceptanceTime(request) {
  const acceptance = request?.quoteAcceptance;
  if (!acceptance || !Number.isFinite(request.quotedAt) || acceptance.quotedAt !== request.quotedAt) return null;
  const time = acceptance.acceptedAt?.toMillis?.();
  return Number.isFinite(time) ? time : null;
}
