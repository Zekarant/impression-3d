import { describe, expect, it } from 'vitest';
import { assertPaymentVersion, canManagePayment, paidAmount, paymentMethodLabel, paymentPatch } from './payments';

const request = { status: 'completed', quote: { total: 3.87 }, estimate: { total: 1 } };

describe('paiement d’une demande', () => {
  it('enregistre ensemble le mode, la date et le montant encaissé', () => {
    const paid = paymentPatch(request, 'transfer', 100);
    expect(paid).toEqual({ paid: true, paymentMethod: 'transfer', paidAt: 100, paidAmount: 3.87 });
    expect(paymentMethodLabel(paid.paymentMethod)).toBe('Virement');
    expect(paidAmount({ ...request, ...paid, estimate: { total: 6 } })).toBe(3.87);
  });

  it('permet de corriger le mode sans changer le montant ni la date', () => {
    const paid = { ...request, paid: true, paidAt: 100, paidAmount: 3.5, paymentMethod: 'transfer' };
    expect(paymentPatch(paid, 'cash', 200)).toEqual({ paid: true, paidAt: 100, paidAmount: 3.5, paymentMethod: 'cash' });
    expect(() => assertPaymentVersion({ ...paid, paymentMethod: 'card' }, paid)).toThrow('Le paiement a changé');
  });

  it('retire le reçu après annulation du paiement', () => {
    const paid = { ...request, ...paymentPatch(request, 'cash', 100) };
    const cancelled = paymentPatch(paid, null);
    expect(cancelled).toEqual({ paid: false, paidAt: null, paymentMethod: null, paidAmount: null });
    expect(paidAmount({ ...paid, ...cancelled })).toBeNull();
  });

  it('prend en charge les anciens paiements dont le mode ou la date sont inconnus', () => {
    const legacy = { ...request, status: 'picked_up', paid: true };
    expect(paidAmount(legacy)).toBe(3.87);
    expect(paymentMethodLabel(legacy.paymentMethod)).toBeNull();
    expect(paymentPatch(legacy, 'other', 100)).toMatchObject({ paidAt: null, paidAmount: 3.87 });
  });

  it('ne propose pas de paiement pour une demande gratuite ou encore en file', () => {
    expect(paidAmount(request)).toBeNull();
    expect(canManagePayment({ ...request, quote: { total: 0 } })).toBe(false);
    expect(canManagePayment({ ...request, status: 'accepted' })).toBe(false);
    expect(canManagePayment({ ...request, quote: null })).toBe(false);
    expect(() => paymentPatch(request, 'unknown', 100)).toThrow('Choisis un mode');
  });
});
