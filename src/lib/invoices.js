import { officialQuote } from './quote-order.js';
// Factures de la micro-entreprise.
//
// Une facture est émise quand le propriétaire enregistre le paiement, et seulement
// si un SIRET est configuré. Son numéro suit une séquence annuelle sans trou
// (F-2027-001, F-2027-002…), tenue dans `config/invoicing` : { year, last }.
// La facture est figée sur la demande (`invoice`) : la modifier ou annuler le
// paiement ne change ni son numéro ni son contenu.

import { materialName } from '../constants/materials.js';
import { paidAmount } from './payments.js';
import { VAT_NOTICE, sellerLines } from './terms.js';

export const INVOICE_COUNTER_DOC = 'invoicing';

export const formatInvoiceNumber = (year, sequence) => `F-${year}-${String(sequence).padStart(3, '0')}`;

export function canIssueInvoice(request, seller) {
  return Boolean(seller?.professional) && !request.invoice && paidAmount(request) !== null;
}

export function invoiceDesignation(request) {
  const credit = officialQuote(request)?.rights?.credit;
  return [
    ['Impression 3D', request.partName || 'Pièce imprimée', materialName(request.material)].filter(Boolean).join(' · '),
    credit && `Modèle : ${credit}`,
  ].filter(Boolean).join('\n');
}

// `counter` : contenu actuel de config/invoicing (ou undefined).
export function nextInvoice(counter, request, seller, now = Date.now()) {
  const year = new Date(now).getFullYear();
  const sequence = counter?.year === year && Number.isInteger(counter.last) && counter.last >= 0 ? counter.last + 1 : 1;
  return {
    counter: { year, last: sequence },
    invoice: {
      number: formatInvoiceNumber(year, sequence),
      issuedAt: now,
      seller: sellerLines(seller).join('\n'),
      customer: [request.firstName, request.lastName].filter(Boolean).join(' '),
      designation: invoiceDesignation(request),
      quantity: request.quantity ?? 1,
      amount: paidAmount(request),
      vatNotice: VAT_NOTICE,
    },
  };
}
