import { describe, expect, it } from 'vitest';
import { canDownloadQuote, quoteGcodeLines, quotePriceLines } from './quote-details';
import { formatPickupDate, quoteAcceptanceTime, quoteSubmissionPatch } from './quote-order';
import { createInvoicePdf, createQuotePdf, createReceiptPdf, invoicePdfFilename, quotePdfFilename, receiptPdfFilename } from './quote-pdf';

const request = {
  id: 'req_4gq2',
  partName: 'Boîtier électrique',
  firstName: 'Élodie',
  lastName: 'Leroux',
  material: 'pla',
  quantity: 3,
  estimate: {
    source: 'quote', total: 3.87, grams: 100, hours: 2,
    breakdown: {
      filaments: [
        { label: 'Violet', material: 'pla', grams: 60, cost: 1.2, hex: '#8655bd' },
        { label: 'Noir', material: 'petg', grams: 40, cost: 1.6, hex: '#252525' },
      ],
      filamentCost: 2.8, machineCost: 3, adjustment: 0,
    },
    promotion: { label: '1 exemplaire offert dès 3', originalTotal: 5.8, discount: 1.93 },
    gcode: { grams: 100, perFilament: [60, 40], purgeGrams: 7 },
  },
};

describe('devis PDF', () => {
  it('efface le prix et la confirmation précédente si le propriétaire valide sans prix', () => {
    expect(quoteSubmissionPatch(null, 500)).toEqual({ status: 'accepted', quote: null, quotedAt: null, quoteAcceptance: null });
    expect(quoteSubmissionPatch(request.estimate, 500)).toMatchObject({ status: 'quoted', quotedAt: 500, quoteAcceptance: null });
  });
  it('reprend la date de remise, les conditions enregistrées et la confirmation du bon devis', () => {
    const paidQuote = {
      ...request, quotedAt: 500, quoteAcceptance: { quotedAt: 500, acceptedAt: { toMillis: () => 600 } },
      estimate: { ...request.estimate, order: { pickupBy: '2026-12-29', seller: 'Colin', terms: 'Conditions version A' } },
    };
    const pdf = createQuotePdf(paidQuote);
    const contents = pdf.internal.pages.flat().join('\n');
    expect(contents).toContain('Remise en main propre');
    expect(contents).toContain('Conditions version A');
    // Les conditions commencent sur leur propre page, sans répéter le grand titre.
    expect(pdf.getNumberOfPages()).toBe(2);
    expect(pdf.internal.pages[2].join('\n')).toContain('IMPRESSION 3D · CONDITIONS DE VENTE');
    expect(pdf.internal.pages[2].join('\n')).not.toContain('(Devis)');
    expect(contents).toContain('29 décembre 2026');
    expect(quoteAcceptanceTime(paidQuote)).toBe(600);
    expect(quoteAcceptanceTime({ ...paidQuote, quotedAt: 700 })).toBeNull();
    expect(formatPickupDate('2026-02-29')).toBeNull();
  });
  it('reprend les montants, la remise et les couleurs du devis enregistré', () => {
    const quote = request.estimate;
    expect(quotePriceLines(quote)).toMatchObject([
      { label: 'Violet · PLA · 60 g', amount: 1.2, hex: '#8655bd' },
      { label: 'Noir · PETG · 40 g', amount: 1.6, hex: '#252525' },
      { label: 'Temps machine · 2 h', amount: 3 },
      { label: '1 exemplaire offert dès 3', amount: -1.93 },
    ]);
    expect(quoteGcodeLines(quote.gcode, true)).toEqual([
      { label: 'Purge indiquée par le slicer', value: '7 g' },
    ]);
    const pdf = createQuotePdf(request);
    expect(pdf.getNumberOfPages()).toBe(1);
    expect(pdf.output().slice(0, 5)).toBe('%PDF-');
    expect(pdf.output('blob').type).toBe('application/pdf');
  });

  it('accepte les anciens devis gratuits et les forfaits, sans inventer de prix par couleur', () => {
    const estimate = { source: 'quote', total: 0, grams: 0, hours: 0 };
    expect(createQuotePdf({ ...request, estimate }).getNumberOfPages()).toBe(1);
    expect(quotePriceLines(estimate)).toEqual([]);
    expect(quotePriceLines({ ...estimate, promotion: { label: 'Offert', originalTotal: 10, discount: 10 } }))
      .toEqual([{ label: 'Forfait avant remise', amount: 10 }, { label: 'Offert', amount: -10 }]);
    expect(quoteGcodeLines({ perFilament: [1, 2], filamentColors: ['#000000', '#ffffff'] }))
      .toEqual([{ label: 'Filament 1', value: '1 g', hex: '#000000' }, { label: 'Filament 2', value: '2 g', hex: '#ffffff' }]);
  });

  it('affiche la fin de validité, remplace les puces illisibles et cite la page Confidentialité', async () => {
    const { buildTerms, sellerFromEnv, termsText } = await import('./terms');
    const seller = sellerFromEnv({ VITE_SELLER_NAME: 'Colin', APP_URL: 'https://impression.example.org/' });
    const terms = termsText(buildTerms(seller));
    expect(terms).toContain('page Confidentialité : https://impression.example.org/#confidentialite');
    const quoted = {
      ...request, quotedAt: Date.parse('2026-12-16T12:00:00Z'),
      estimate: { ...request.estimate, order: { pickupBy: '2026-12-29', seller: 'Colin', terms } },
    };
    const contents = createQuotePdf(quoted).internal.pages.flat().join('\n');
    // L'apostrophe typographique est encodée en WinAnsi dans le flux du PDF.
    expect(contents).toMatch(/Valable jusqu.au 15 janvier 2027/);
    expect(contents).toMatch(/\(- les armes, pièces d.armes/);
    expect(contents).not.toContain('? les armes');
    expect(sellerFromEnv({ APP_URL: 'javascript:alert(1)' }).siteUrl).toBe('');
    expect(sellerFromEnv({ VERCEL_PROJECT_PRODUCTION_URL: 'impression.vercel.app' }).siteUrl).toBe('https://impression.vercel.app');
  });

  it('refuse une estimation indicative', () => {
    const estimate = { source: 'gcode', total: 3 };
    expect(canDownloadQuote(estimate)).toBe(false);
    expect(createQuotePdf.bind(null, { ...request, estimate })).toThrow('Devis indisponible');
  });

  it('pagine un devis long et donne un nom de téléchargement stable', () => {
    const breakdown = { ...request.estimate.breakdown, filaments: Array.from({ length: 40 }, (_, i) => ({
      label: `Couleur spéciale pour la pièce principale et le support ${i + 1}`, material: 'pla', grams: 12, cost: 0.3,
    })) };
    expect(createQuotePdf({ ...request, estimate: { ...request.estimate, breakdown } }).getNumberOfPages()).toBeGreaterThan(1);
    expect(quotePdfFilename({ id: '../réf_12' })).toBe('devis-impression-3d-rf_12.pdf');
    expect(quotePdfFilename(request)).toBe('devis-impression-3d-req_4gq2.pdf');
  });
});

describe('reçu PDF', () => {
  it('génère un reçu pour un paiement enregistré et pour un paiement historique', () => {
    const paid = { ...request, paid: true, paidAmount: 3.5, paymentMethod: 'transfer', paidAt: 100 };
    expect(createReceiptPdf(paid).output().slice(0, 5)).toBe('%PDF-');
    expect(createReceiptPdf({ ...request, paid: true }).getNumberOfPages()).toBe(1);
    expect(receiptPdfFilename(paid)).toBe('recu-impression-3d-req_4gq2.pdf');
  });

  it('refuse un reçu sans paiement enregistré, même si un montant est présent', () => {
    expect(() => createReceiptPdf({ ...request, paid: false, paidAmount: 3.5 })).toThrow('Reçu indisponible');
  });
});

describe('facture PDF', () => {
  it('reprend le numéro, le vendeur, le client et la mention de TVA figés', () => {
    const invoiced = {
      ...request, paid: true, paidAmount: 3.87, paymentMethod: 'cash', paidAt: Date.parse('2027-03-02T10:00:00Z'),
      invoice: {
        number: 'F-2027-004', issuedAt: Date.parse('2027-03-02T10:00:00Z'), seller: 'Colin EI\nSIRET : 12345678900012',
        customer: 'Élodie Leroux', designation: 'Impression 3D · Boîtier', quantity: 3, amount: 3.87,
        vatNotice: 'TVA non applicable, art. 293 B du CGI',
      },
    };
    const contents = createInvoicePdf(invoiced).internal.pages.flat().join('\n');
    expect(contents).toContain('F-2027-004');
    expect(contents).toContain('SIRET : 12345678900012');
    expect(contents).toContain('TVA non applicable, art. 293 B du CGI');
    expect(contents).toContain('1,29');
    expect(contents).not.toContain('arrondi');
    expect(contents).not.toContain('Adresse non communiqu');

    const complete = { ...invoiced, paymentMethod: 'transfer', invoice: {
      ...invoiced.invoice, amount: 4, customerAddress: '1 rue des Tests\n42000 Saint-Étienne',
      soldAt: Date.parse('2027-03-01T10:00:00Z'), paidAt: invoiced.paidAt, paymentMethod: 'cash', paymentTerms: 'Escompte : néant.',
    } };
    const text = createInvoicePdf(complete).internal.pages.flat().join('\n');
    for (const part of ['1 rue des Tests', '1 mars 2027', '2 mars 2027', 'arrondi', 'Escompte']) expect(text).toContain(part);
    // Changer le mode de paiement après coup ne modifie pas la facture.
    expect(text).not.toContain('Virement');
    const refused = { ...complete, invoice: { ...complete.invoice, customerAddress: null } };
    expect(createInvoicePdf(refused).internal.pages.flat().join('\n')).toContain('Adresse non communiqu');
    expect(invoicePdfFilename(invoiced)).toBe('facture-F-2027-004.pdf');
    expect(() => createInvoicePdf(request)).toThrow('Facture indisponible');
  });
});
