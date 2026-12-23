import { jsPDF } from 'jspdf';
import { materialName } from '../constants/materials.js';
import { canDownloadQuote, quoteGcodeLines, quoteMeasures, quotePriceLines } from './quote-details.js';
import { formatPickupDate, officialQuote, PAYMENT_TIMING, PICKUP_METHOD, quoteAcceptanceTime } from './quote-order.js';
import { formatDate, formatEuros } from './utils.js';
import { paidAmount, paymentMethodLabel } from './payments.js';
import { quoteValidUntil } from './terms.js';
import { LEGAL_GUARANTEE_TITLE } from '../constants/legal-guarantee.js';

const MARGIN = 17;
const INK = '#21192f';
const MUTED = '#5d526a';
const VIOLET = '#542797';
const TINT = '#f3edfb';
const RULE = '#e5dceb';

// Helvetica utilise WinAnsi. Les espaces fines de fr-FR et les tirets
// typographiques sont normalisés pour garder le document lisible et sélectionnable.
const pdfText = value => String(value ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim()
  .replace(/(\d) (g|h|min|%|€)(?=\s|$)/gu, '$1\u00a0$2')
  .replace(/[−–—]/gu, '-')
  // Les puces n'existent pas en WinAnsi : sans ça, elles sortent en « ? ».
  .replace(/[•‣◦▪]/gu, '-')
  .replace(/[^\x20-\x7e\xa0-\xffŒœŸ€‘’“”…]/gu, '?');

function pdfFilename(request, prefix) {
  const ref = String(request.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  return `${prefix}-impression-3d${ref ? `-${ref}` : ''}.pdf`;
}

export const quotePdfFilename = request => pdfFilename(request, 'devis');
export const receiptPdfFilename = request => pdfFilename(request, 'recu');

function createRequestPdf(request, { receipt = false, invoice = null, total }) {
  const title = invoice ? 'Facture' : receipt ? 'Reçu de paiement' : 'Devis';
  const documentTitle = invoice ? `Facture ${invoice.number} · Impression 3D`
    : receipt ? 'Reçu de paiement · Impression 3D' : 'Devis d’impression 3D';
  const pdf = new jsPDF({ format: 'a4', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({ title: documentTitle, creator: 'Impression 3D' });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const right = width - MARGIN;
  const contentWidth = right - MARGIN;
  const bottom = height - 23;
  let y;

  function style(size, color = INK, font = 'normal') {
    pdf.setFont('helvetica', font);
    pdf.setFontSize(size);
    pdf.setTextColor(color);
  }

  // Pages suivantes : un simple rappel discret, sans répéter le grand titre.
  let runningTitle = title;
  function header(firstPage) {
    pdf.setFillColor(VIOLET).rect(0, 0, width, 3, 'F');
    style(10, VIOLET, 'bold');
    if (!firstPage) {
      pdf.text(pdfText(`IMPRESSION 3D · ${runningTitle.toUpperCase()}`), MARGIN, 16);
      y = 27;
      return;
    }
    pdf.text('IMPRESSION 3D', MARGIN, 16);
    style(29, INK, 'bold');
    pdf.text(title, MARGIN, 31);
    y = 44;
  }

  function reserve(space) {
    if (y + space <= bottom) return;
    pdf.addPage();
    header(false);
  }

  // Encadré qui peut courir sur plusieurs pages : chaque ligne trace ses deux bords.
  let framed = false;
  const frameEdge = top => pdf.setDrawColor(INK).setLineWidth(0.3).line(MARGIN - 4, top, right + 4, top);
  const frameSides = step => pdf.setDrawColor(INK).setLineWidth(0.3)
    .line(MARGIN - 4, y - step + 1.8, MARGIN - 4, y + 1.8).line(right + 4, y - step + 1.8, right + 4, y + 1.8);

  function paragraph(value, size = 10, color = MUTED, font = 'normal', step = 5.2) {
    style(size, color, font);
    for (const line of pdf.splitTextToSize(pdfText(value), contentWidth)) {
      reserve(step);
      style(size, color, font);
      pdf.text(line, MARGIN, y);
      if (framed) frameSides(step);
      y += step;
    }
  }

  function rowLabel(label, hex) {
    const swatch = /^#[0-9a-f]{6}$/i.test(hex ?? '');
    const labelX = MARGIN + (swatch ? 7 : 0);
    style(10.5);
    return { swatch, labelX, lines: pdf.splitTextToSize(pdfText(label), contentWidth - 44 - (labelX - MARGIN)) };
  }

  function table(title, column, rows) {
    if (!rows.length) return;

    const tableHeader = () => {
      pdf.setFillColor(TINT).roundedRect(MARGIN, y, contentWidth, 9, 1.8, 1.8, 'F');
      style(10, VIOLET, 'bold');
      pdf.text(pdfText(title), MARGIN + 3, y + 6);
      pdf.text(pdfText(column), right - 3, y + 6, { align: 'right' });
      y += 12;
    };

    reserve(12 + rowLabel(rows[0].label, rows[0].hex).lines.length * 5 + 3);
    tableHeader();
    for (const row of rows) {
      const { swatch, labelX, lines } = rowLabel(row.label, row.hex);
      const rowHeight = lines.length * 5 + 3;
      if (y + rowHeight > bottom) {
        reserve(rowHeight);
        tableHeader();
      }
      if (swatch) pdf.setFillColor(row.hex).setDrawColor(RULE).circle(MARGIN + 2, y + 3, 1.5, 'FD');
      style(10.5);
      lines.forEach((line, i) => pdf.text(line, labelX, y + 4.5 + 5 * i));
      pdf.text(pdfText(row.value), right - 3, y + 4.5, { align: 'right' });
      y += rowHeight;
      pdf.setDrawColor(RULE).setLineWidth(0.18).line(MARGIN, y, right, y);
    }
    y += 7;
  }

  function totalBox(label, amount) {
    reserve(20);
    pdf.setFillColor(VIOLET).roundedRect(MARGIN, y, contentWidth, 19, 2.5, 2.5, 'F');
    style(12, '#ffffff', 'bold');
    pdf.text(label, MARGIN + 5, y + 11.7);
    style(19, '#ffffff', 'bold');
    pdf.text(pdfText(formatEuros(amount)), right - 5, y + 12.2, { align: 'right' });
    y += 25;
  }

  function block(heading, text) {
    reserve(15);
    paragraph(heading, 11, INK, 'bold');
    text.split('\n').forEach(line => paragraph(line));
    y += 4;
  }

  function finish() {
    const pages = pdf.getNumberOfPages();
    for (let page = 1; page <= pages; page++) {
      pdf.setPage(page);
      pdf.setDrawColor(RULE).setLineWidth(0.2).line(MARGIN, height - 17, right, height - 17);
      style(9, MUTED);
      pdf.text(documentTitle, MARGIN, height - 11);
      pdf.text(`${page} / ${pages}`, right, height - 11, { align: 'right' });
    }
    return pdf;
  }

  const longDate = value => formatDate(value, { day: 'numeric', month: 'long', year: 'numeric' });
  header(true);

  if (invoice) {
    paragraph(`Facture n° ${invoice.number}`, 18, INK, 'bold', 8);
    paragraph(`Émise le ${longDate(invoice.issuedAt)}`);
    if (invoice.soldAt) paragraph(`Date de la vente : ${longDate(invoice.soldAt)}`);
    if (request.id) paragraph(`Référence de la commande : ${request.id}`);
    y += 6;
    if (invoice.seller) block('Vendeur', invoice.seller);
    // Les factures d'avant l'ajout de l'adresse n'ont pas ce champ.
    const address = invoice.customerAddress === null ? 'Adresse non communiquée, à la demande du client' : invoice.customerAddress;
    if (invoice.customer) block('Client', [invoice.customer, address].filter(Boolean).join('\n'));
    const exactUnitPrice = Number.isInteger(Math.round(invoice.amount * 100) / invoice.quantity);
    const unitPrice = `${formatEuros(invoice.amount / invoice.quantity)}${exactUnitPrice ? '' : ' (arrondi)'}`;
    table('Désignation', 'Montant HT', [{
      label: `${invoice.designation.replace(/\n/g, ' · ')} · Quantité : ${invoice.quantity} · Prix unitaire HT : ${unitPrice}`,
      value: formatEuros(invoice.amount),
    }]);
    totalBox('Total HT, payé', invoice.amount);
    // Paiement figé à l'émission, sauf sur les premières factures.
    const { paidAt, paymentMethod } = 'paidAt' in invoice ? invoice : request;
    const paidOn = Number.isFinite(paidAt) && paidAt > 0 ? ` le ${longDate(paidAt)}` : '';
    paragraph(`Payée${paidOn} · ${paymentMethodLabel(paymentMethod) ?? 'mode non renseigné'}`, 11, INK);
    paragraph(invoice.vatNotice, 11, INK, 'bold');
    if (invoice.paymentTerms) {
      y += 3;
      paragraph(invoice.paymentTerms, 9, MUTED, 'normal', 4.6);
    }
    return finish();
  }

  paragraph(request.partName || 'Pièce à imprimer', 18, INK, 'bold', 8);
  const credit = officialQuote(request)?.rights?.credit;
  if (credit) paragraph(`Modèle : ${credit}`);
  const client = [request.firstName, request.lastName].filter(Boolean).join(' ');
  if (client) paragraph(client, 11, INK);
  if (!receipt) paragraph([`Quantité : ${request.quantity ?? 1}`, materialName(request.material)].filter(Boolean).join(' · '));
  if (request.id) paragraph(`Référence : ${request.id}`);
  const date = receipt ? request.paidAt : request.quotedAt;
  if (Number.isFinite(date) && date > 0) {
    paragraph(`${receipt ? 'Payé le' : 'Émis le'} ${formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' })}`);
  }
  const order = officialQuote(request)?.order;
  const acceptedAt = quoteAcceptanceTime(request);
  const pickupDate = formatPickupDate(order?.pickupBy);
  if (!receipt && acceptedAt) {
    paragraph(`Commande confirmée le ${formatDate(acceptedAt, { day: 'numeric', month: 'long', year: 'numeric' })}`);
  } else if (!receipt && quoteValidUntil(request.quotedAt)) {
    paragraph(`Valable jusqu’au ${longDate(quoteValidUntil(request.quotedAt))}`);
  }
  y += 6;

  if (receipt) {
    paragraph(`Mode de paiement : ${paymentMethodLabel(request.paymentMethod) ?? 'Non renseigné'}`, 11, INK);
    y += 5;
  } else {
    const quote = officialQuote(request);
    const prices = quotePriceLines(quote).map(row => ({
      ...row,
      value: `${row.signed && row.amount > 0 ? '+' : ''}${formatEuros(row.amount)}`,
    }));
    const { weight, duration } = quoteMeasures(quote);
    if (!quote.breakdown && (weight || duration)) {
      paragraph([weight && `Filament : ${weight}`, duration && `Temps machine : ${duration}`].filter(Boolean).join(' · '));
      y += 3;
    }
    table('Détail du devis', 'Montant', prices);
    const gcode = quoteGcodeLines(quote.gcode, Boolean(quote.breakdown?.filaments?.length));
    table('Mesures du G-code', 'Poids', gcode);
  }

  totalBox(receipt ? 'Montant encaissé' : 'Total du devis', total);

  if (!receipt && (order || acceptedAt)) {
    paragraph(PICKUP_METHOD, 11, INK, 'bold');
    paragraph(PAYMENT_TIMING);
    if (pickupDate) paragraph(`Pièce prête au plus tard le ${pickupDate}`);
  }

  if (typeof order?.seller === 'string' && order.seller) {
    reserve(15);
    paragraph('Informations sur le vendeur et le site', 11, INK, 'bold');
    order.seller.split('\n').forEach(line => paragraph(line));
  }
  // Les conditions commencent sur leur propre page : la première reste un devis lisible d'un coup d'œil.
  if (!receipt && typeof order?.terms === 'string' && order.terms) {
    runningTitle = 'Conditions de vente';
    pdf.addPage();
    header(false);
    paragraph('Conditions de vente de ce devis', 16, INK, 'bold', 8);
    y += 2;
    // termsText écrit les titres de section en capitales : on les met en gras.
    const isHeading = line => /\p{Lu}/u.test(line) && line === line.toLocaleUpperCase('fr-FR');
    const boxHeading = LEGAL_GUARANTEE_TITLE.toUpperCase();
    const closeFrame = () => {
      if (!framed) return;
      framed = false;
      frameEdge(y - 5.2 + 1.8);
      y += 5.2;
    };
    for (const line of order.terms.split('\n')) {
      if (isHeading(line)) {
        closeFrame();
        reserve(16);
        if (line === boxHeading) {
          framed = true;
          frameEdge(y - 3.4);
          y += 2;
          frameSides(7.2);
        }
        paragraph(line, 10.5, INK, 'bold');
      } else if (line || !framed) {
        paragraph(line);
      }
    }
    closeFrame();
  }

  return finish();
}

export function createQuotePdf(request) {
  const quote = officialQuote(request);
  if (!canDownloadQuote(quote)) throw new TypeError('Devis indisponible');
  return createRequestPdf(request, { total: quote.total });
}

export function createReceiptPdf(request) {
  const total = paidAmount(request);
  if (total === null) throw new TypeError('Reçu indisponible');
  return createRequestPdf(request, { receipt: true, total });
}

export const invoicePdfFilename = request => `facture-${request.invoice.number}.pdf`;

export function createInvoicePdf(request) {
  if (!request.invoice) throw new TypeError('Facture indisponible');
  return createRequestPdf(request, { invoice: request.invoice });
}

export function downloadInvoicePdf(request) {
  createInvoicePdf(request).save(invoicePdfFilename(request));
}

export function downloadQuotePdf(request) {
  createQuotePdf(request).save(quotePdfFilename(request));
}

export function downloadReceiptPdf(request) {
  createReceiptPdf(request).save(receiptPdfFilename(request));
}
