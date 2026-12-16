import { officialQuote } from './quote-order.js';

export const PAYMENT_METHODS = {
  cash: 'Espèces',
  transfer: 'Virement',
  card: 'Carte bancaire',
  other: 'Autre',
};

export const paymentMethodLabel = method => Object.hasOwn(PAYMENT_METHODS, method) ? PAYMENT_METHODS[method] : null;

const isPositiveAmount = amount => Number.isFinite(amount) && amount > 0;

export function paidAmount(request) {
  if (request.paid !== true) return null;
  // Le repli sur l'estimation ne sert qu'aux anciennes demandes payées avant le
  // devis officiel : les règles refusent désormais de marquer payée une demande
  // sans devis officiel, et bornent l'estimation envoyée par le demandeur.
  const amount = request.paidAmount ?? officialQuote(request)?.total ?? request.estimate?.total;
  return isPositiveAmount(amount) ? amount : null;
}

export function canManagePayment(request) {
  return ['completed', 'picked_up'].includes(request.status) &&
    (paidAmount(request) !== null || isPositiveAmount(officialQuote(request)?.total));
}

export function paymentPatch(request, method, now = Date.now()) {
  if (method === null && request.paid === true) {
    return { paid: false, paidAt: null, paymentMethod: null, paidAmount: null };
  }
  if (!canManagePayment(request) || !paymentMethodLabel(method)) {
    throw new Error('Choisis un mode de paiement pour une demande à régler.');
  }
  return {
    paid: true,
    paidAt: request.paid === true ? request.paidAt ?? null : now,
    paymentMethod: method,
    paidAmount: paidAmount(request) ?? officialQuote(request).total,
  };
}

export function assertPaymentVersion(current, expected) {
  if (expected && ['paid', 'paidAt', 'paymentMethod', 'paidAmount'].some(
    field => (current[field] ?? null) !== (expected[field] ?? null),
  )) {
    const error = new Error('Le paiement a changé. Rouvre la demande pour voir sa dernière version.');
    error.code = 'request-changed';
    throw error;
  }
}
