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

// Règlement comptant à la remise : la facture est émise déjà payée, mais ces mentions
// restent obligatoires (escompte, pénalités de retard, indemnité entre professionnels).
export const PAYMENT_TERMS = 'Règlement comptant à la remise de la pièce. Escompte pour paiement anticipé : néant. '
  + 'Pénalités en cas de retard : taux d’intérêt légal. Pour un client professionnel : trois fois ce taux '
  + 'et une indemnité forfaitaire de 40 € pour frais de recouvrement.';
export const ADDRESS_MAX_LENGTH = 300;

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

const cleanAddress = address => String(address ?? '').split('\n').map(line => line.trim()).filter(Boolean)
  .join('\n').slice(0, ADDRESS_MAX_LENGTH);

const dateOr = (value, fallback) => (Number.isFinite(value) && value > 0 ? value : fallback);

// `counter` : contenu actuel de config/invoicing (ou undefined).
// `address` : adresse du client, vide s'il a refusé de la donner.
export function nextInvoice(counter, request, seller, now = Date.now(), address = '') {
  const year = new Date(now).getFullYear();
  const sequence = counter?.year === year && Number.isInteger(counter.last) && counter.last >= 0 ? counter.last + 1 : 1;
  return {
    counter: { year, last: sequence },
    invoice: {
      number: formatInvoiceNumber(year, sequence),
      issuedAt: now,
      seller: sellerLines(seller).join('\n'),
      customer: [request.firstName, request.lastName].filter(Boolean).join(' '),
      customerAddress: cleanAddress(address) || null,
      // Date de la vente : la remise de la pièce, sinon le paiement.
      soldAt: dateOr(request.pickedUpAt, dateOr(request.paidAt, now)),
      paidAt: dateOr(request.paidAt, null),
      paymentMethod: request.paymentMethod ?? null,
      designation: invoiceDesignation(request),
      quantity: request.quantity ?? 1,
      amount: paidAmount(request),
      vatNotice: VAT_NOTICE,
      paymentTerms: PAYMENT_TERMS,
    },
  };
}
