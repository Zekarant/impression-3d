import { officialQuote } from './quote-order.js';
import { materialName } from '../constants/materials';
import { isTerminal, STATUSES } from '../constants/statuses';
import { dateRange, localDay } from './local-date';
import { paidAmount, paymentMethodLabel } from './payments';

export function buildHistoryReport(requests, from = '', to = '') {
  const range = dateRange(from, to);
  const rows = [];
  let totalCount = 0;
  let paidCents = 0;
  let dueCents = 0;

  for (const request of requests) {
    if (request.status !== 'completed' && !isTerminal(request.status)) continue;
    totalCount++;

    const finished = request.status === 'completed' || request.status === 'picked_up';
    const submittedOn = localDay(request.createdAt);
    const completedOn = finished ? localDay(request.completedAt) : '';
    const day = completedOn || submittedOn;
    if (!range.includes(day)) continue;

    const received = finished ? paidAmount(request) : null;
    const price = officialQuote(request)?.total ?? received;
    const amount = finished && Number.isFinite(price) && price >= 0 ? Math.round(price * 100) : null;
    const paid = amount === null ? null : received === null ? 0 : Math.round(received * 100);
    const due = amount === null ? null : Math.max(0, amount - paid);
    paidCents += paid ?? 0;
    dueCents += due ?? 0;
    rows.push({ request, day, submittedOn, completedOn, amount, paid, due });
  }

  rows.sort((a, b) => b.day.localeCompare(a.day) || (b.request.createdAt ?? 0) - (a.request.createdAt ?? 0));
  return { rows, totalCount, paidCents, dueCents, invalidRange: range.invalid };
}

function csvCell(value) {
  const text = String(value ?? '');
  // Les noms des pièces et des demandeurs doivent rester du texte dans Excel.
  const safe = /^[=+\-@＝＋－＠\t\r\n]/u.test(text) || /^[=+\-@＝＋－＠]/u.test(text.trimStart()) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

const csvAmount = cents => cents === null ? '' : (cents / 100).toFixed(2).replace('.', ',');

export function serializeHistoryCsv(rows) {
  const lines = [[
    'Référence', 'Pièce', 'Demandeur', 'Statut', 'Matériau', 'Quantité',
    'Date de référence', 'Date de demande', 'Fin d’impression', 'Date de paiement',
    'Montant enregistré (€)', 'Encaissé (€)', 'Reste à régler (€)',
  ]];

  for (const { request, day, submittedOn, completedOn, amount, paid, due } of rows) {
    lines.push([
      request.id, request.partName, [request.firstName, request.lastName].filter(Boolean).join(' '),
      STATUSES[request.status].label, materialName(request.material) || request.material, request.quantity,
      day, submittedOn, completedOn, paid > 0 ? localDay(request.paidAt) : '',
      csvAmount(amount), csvAmount(paid), csvAmount(due),
    ]);
  }

  return toCsv(lines);
}

const toCsv = lines => '\uFEFF' + lines.map(line => line.map(csvCell).join(';')).join('\r\n') + '\r\n';

// Livre des recettes : un encaissement par ligne, dans l'ordre chronologique,
// filtr\u00E9 sur la date de paiement. Les paiements anciens sans date passent en t\u00EAte.
export function buildLedger(requests, from = '', to = '') {
  const range = dateRange(from, to);
  const rows = requests.flatMap(request => {
    const amount = paidAmount(request);
    if (amount === null) return [];
    const day = localDay(request.paidAt);
    if (!range.includes(day)) return [];
    return [{ request, day, cents: Math.round(amount * 100) }];
  });
  rows.sort((a, b) => (a.request.paidAt ?? 0) - (b.request.paidAt ?? 0));
  return { rows, totalCents: rows.reduce((sum, row) => sum + row.cents, 0), invalidRange: range.invalid };
}

export function serializeLedgerCsv(rows) {
  const lines = [[
    'Date d\u2019encaissement', 'N\u00B0 de facture', 'Client', 'Nature de la recette',
    'Montant encaiss\u00E9 (\u20AC)', 'Mode de paiement', 'R\u00E9f\u00E9rence de la commande',
  ]];
  for (const { request, day, cents } of rows) {
    lines.push([
      day, request.invoice?.number ?? '',
      [request.firstName, request.lastName].filter(Boolean).join(' '),
      `Vente \u00B7 impression 3D \u00B7 ${request.partName || 'pi\u00E8ce'}`,
      csvAmount(cents), paymentMethodLabel(request.paymentMethod) ?? '', request.id,
    ]);
  }
  return toCsv(lines);
}
