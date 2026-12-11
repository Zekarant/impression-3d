import { jsPDF } from 'jspdf';
import { materialName } from '../constants/materials.js';
import { canDownloadQuote, quoteGcodeLines, quoteMeasures, quotePriceLines } from './quote-details.js';
import { formatDate, formatEuros } from './utils.js';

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
  .replace(/[^\x20-\x7e\xa0-\xffŒœŸ€‘’“”…]/gu, '?');

export function quotePdfFilename(request) {
  const ref = String(request.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  return ref ? `devis-impression-3d-${ref}.pdf` : 'devis-impression-3d.pdf';
}

export function createQuotePdf(request) {
  const quote = request.estimate;
  if (!canDownloadQuote(quote)) throw new TypeError('Devis indisponible');

  const pdf = new jsPDF({ format: 'a4', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({ title: 'Devis d’impression 3D', creator: 'Impression 3D' });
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

  function header(firstPage) {
    pdf.setFillColor(VIOLET).rect(0, 0, width, 3, 'F');
    style(10, VIOLET, 'bold');
    pdf.text('IMPRESSION 3D', MARGIN, 16);
    style(firstPage ? 29 : 16, INK, 'bold');
    pdf.text('Devis', MARGIN, firstPage ? 31 : 25);
    y = firstPage ? 44 : 37;
  }

  function reserve(space) {
    if (y + space <= bottom) return;
    pdf.addPage();
    header(false);
  }

  function paragraph(value, size = 10, color = MUTED, font = 'normal', step = 5.2) {
    style(size, color, font);
    for (const line of pdf.splitTextToSize(pdfText(value), contentWidth)) {
      reserve(step);
      style(size, color, font);
      pdf.text(line, MARGIN, y);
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

  header(true);
  paragraph(request.partName || 'Pièce à imprimer', 18, INK, 'bold', 8);
  const client = [request.firstName, request.lastName].filter(Boolean).join(' ');
  if (client) paragraph(client, 11, INK);
  paragraph([`Quantité : ${request.quantity ?? 1}`, materialName(request.material)].filter(Boolean).join(' · '));
  if (request.id) paragraph(`Référence : ${request.id}`);
  if (Number.isFinite(request.quotedAt) && request.quotedAt > 0) {
    paragraph(`Émis le ${formatDate(request.quotedAt, { day: 'numeric', month: 'long', year: 'numeric' })}`);
  }
  y += 6;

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

  reserve(20);
  pdf.setFillColor(VIOLET).roundedRect(MARGIN, y, contentWidth, 19, 2.5, 2.5, 'F');
  style(12, '#ffffff', 'bold');
  pdf.text('Total du devis', MARGIN + 5, y + 11.7);
  style(19, '#ffffff', 'bold');
  pdf.text(pdfText(formatEuros(quote.total)), right - 5, y + 12.2, { align: 'right' });

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setDrawColor(RULE).setLineWidth(0.2).line(MARGIN, height - 17, right, height - 17);
    style(9, MUTED);
    pdf.text('Devis d’impression 3D', MARGIN, height - 11);
    pdf.text(`${page} / ${pages}`, right, height - 11, { align: 'right' });
  }
  return pdf;
}

export function downloadQuotePdf(request) {
  createQuotePdf(request).save(quotePdfFilename(request));
}
