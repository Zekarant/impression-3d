import { describe, expect, it } from 'vitest';
import { canIssueInvoice, formatInvoiceNumber, nextInvoice } from './invoices';
import { buildTerms, sellerFromEnv, sellerLines, termsText } from './terms';
import { rightsValue } from '../constants/model-rights';
import { buildLedger, serializeLedgerCsv } from './history-export';
import { retentionDecision } from './retention';

const pro = sellerFromEnv({ VITE_SELLER_NAME: 'Colin Test', VITE_SELLER_SIRET: '123 456 789 00012', VITE_SELLER_ADDRESS: '1 rue X', VITE_SELLER_PHONE: '01 23 45 67 89', VITE_SELLER_MEDIATOR: 'Médiateur Y' });
const particulier = sellerFromEnv({ VITE_SELLER_NAME: 'Colin', VITE_SELLER_EMAIL: 'a@b.c' });
const paid = { id: 'r1', partName: 'Clip', firstName: 'Ana', lastName: 'B', quantity: 2, material: 'pla',
  paid: true, paidAt: Date.parse('2027-03-02T10:00:00Z'), paidAmount: 4.5, paymentMethod: 'cash' };

describe('vendeur et conditions', () => {
  it('distingue particulier et micro-entreprise', () => {
    expect(pro.professional).toBe(true);
    expect(pro.siret).toBe('12345678900012');
    expect(sellerLines(pro)).toContain('TVA non applicable, art. 293 B du CGI');
    expect(sellerLines(pro)).toContain('Téléphone : 01 23 45 67 89');
    expect(sellerLines(particulier)[0]).toMatch(/particulier/);
    expect(particulier.professional).toBe(false);
  });

  it('adapte la rétractation, les garanties et la médiation', () => {
    const proText = termsText(buildTerms(pro));
    expect(proText).toMatch(/L221-28/);
    expect(proText).toMatch(/garantie légale de conformité/);
    expect(proText).toMatch(/Médiateur Y/);
    const partText = termsText(buildTerms(particulier));
    expect(partText).not.toMatch(/L221-28/);
    expect(partText).toMatch(/entre particuliers/);
    expect(partText).toMatch(/NC/);
  });
});

describe('factures', () => {
  it('numérote sans trou et repart à 1 chaque année', () => {
    expect(formatInvoiceNumber(2027, 7)).toBe('F-2027-007');
    const now = Date.parse('2027-03-02T12:00:00Z');
    expect(nextInvoice(undefined, paid, pro, now).invoice.number).toBe('F-2027-001');
    expect(nextInvoice({ year: 2027, last: 4 }, paid, pro, now)).toMatchObject({
      counter: { year: 2027, last: 5 }, invoice: { number: 'F-2027-005', amount: 4.5, customer: 'Ana B', quantity: 2 },
    });
    expect(nextInvoice({ year: 2026, last: 40 }, paid, pro, now).invoice.number).toBe('F-2027-001');
  });

  it('fige l’adresse, la date de vente, le paiement et les conditions de règlement', () => {
    const pickedUpAt = Date.parse('2027-03-01T10:00:00Z');
    const { invoice } = nextInvoice(undefined, { ...paid, pickedUpAt }, pro, paid.paidAt, '  1 rue X \n\n 42000 Saint-Étienne ');
    expect(invoice).toMatchObject({
      customerAddress: '1 rue X\n42000 Saint-Étienne', soldAt: pickedUpAt, paidAt: paid.paidAt, paymentMethod: 'cash',
    });
    expect(invoice.paymentTerms).toMatch(/Escompte.*néant.*Pénalités.*40 €/);
    // Refus du client, pièce payée avant d'être marquée retirée.
    expect(nextInvoice(undefined, paid, pro).invoice).toMatchObject({ customerAddress: null, soldAt: paid.paidAt });
    expect(Object.values(nextInvoice(undefined, { ...paid, paidAt: undefined, paymentMethod: undefined }, pro).invoice)).not.toContain(undefined);
  });

  it('n’émet qu’avec un SIRET, un paiement et une seule fois', () => {
    expect(canIssueInvoice(paid, pro)).toBe(true);
    expect(canIssueInvoice(paid, particulier)).toBe(false);
    expect(canIssueInvoice({ ...paid, paid: false }, pro)).toBe(false);
    expect(canIssueInvoice({ ...paid, invoice: { number: 'F-2027-001' } }, pro)).toBe(false);
  });

  it('cite l’auteur du modèle quand la licence le demande', () => {
    const request = { ...paid, quote: { rights: rightsValue('free', ' « Clip » par Alex, CC BY ') } };
    expect(nextInvoice(undefined, request, pro).invoice.designation).toMatch(/Modèle : « Clip » par Alex, CC BY$/);
    expect(rightsValue('original', 'ignoré')).toEqual({ status: 'original', credit: null });
    expect(rightsValue('inconnu')).toBeNull();
  });

  it('garde une demande facturée 10 ans', () => {
    const closed = Date.parse('2027-03-02T10:00:00Z');
    const later = Date.parse('2029-01-01T00:00:00Z');
    expect(retentionDecision({ status: 'picked_up', pickedUpAt: closed, detailsPurgedAt: 1, invoice: {} }, null, later))
      .toEqual({ action: 'request', dueAt: Date.parse('2038-01-01T00:00:00Z') });
  });
});

describe('livre des recettes', () => {
  it('liste les encaissements par date de paiement', () => {
    const older = { ...paid, id: 'r0', paidAt: Date.parse('2027-01-05T10:00:00Z'), paidAmount: 3, invoice: { number: 'F-2027-001' } };
    const unpaid = { ...paid, id: 'r2', paid: false };
    const ledger = buildLedger([paid, unpaid, older]);
    expect(ledger.rows.map(row => row.request.id)).toEqual(['r0', 'r1']);
    expect(ledger.totalCents).toBe(750);
    expect(buildLedger([paid, older], '2027-02-01').rows).toHaveLength(1);
    const csv = serializeLedgerCsv(ledger.rows);
    expect(csv).toMatch(/"2027-01-05";"F-2027-001";"Ana B";"Vente · impression 3D · Clip";"3,00";"Espèces";"r0"/);
  });
});
