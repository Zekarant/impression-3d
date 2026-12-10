import { materialName } from '../constants/materials';
import { isTerminal, STATUSES } from '../constants/statuses';

function localDay(timestamp) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function buildHistoryReport(requests, from = '', to = '') {
  const invalidRange = Boolean(from && to && from > to);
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
    if (invalidRange || ((from || to) && !day) || (from && day < from) || (to && day > to)) continue;

    const price = request.estimate?.total;
    const amount = finished && Number.isFinite(price) && price >= 0 ? Math.round(price * 100) : null;
    const paid = amount === null ? null : request.paid === true ? amount : 0;
    const due = amount === null ? null : amount - paid;
    paidCents += paid ?? 0;
    dueCents += due ?? 0;
    rows.push({ request, day, submittedOn, completedOn, amount, paid, due });
  }

  rows.sort((a, b) => b.day.localeCompare(a.day) || (b.request.createdAt ?? 0) - (a.request.createdAt ?? 0));
  return { rows, totalCount, paidCents, dueCents, invalidRange };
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

  return '\uFEFF' + lines.map(line => line.map(csvCell).join(';')).join('\r\n') + '\r\n';
}
