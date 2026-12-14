import { describe, expect, it } from 'vitest';
import { buildPrintOutcome } from './print-outcome';
import { computeRefunds } from './spools';
import { applyLocalStatusChange } from './status-audit';
import { printedQuantityPatch } from './batch-progress';

const request = {
  id: 'r1', order: 12, status: 'printing', printStartedAt: 300, quotedAt: 180,
  estimate: { total: 5, hours: 2, source: 'quote' },
};
const spools = new Map([['black', { id: 'black', name: 'PLA noir', remainingGrams: 10 }]]);

describe('enregistrement des tentatives d’impression', () => {
  it('distingue la correction du compteur et la clôture du lot en mode local', () => {
    const batch = { ...request, quantity: 5, printedQuantity: 2 };
    const partial = { ...batch, ...printedQuantityPatch(batch, batch, 4) };
    expect(partial).toMatchObject({ status: 'printing', printedQuantity: 4 });
    const outcome = buildPrintOutcome(partial, partial, null, 500, spools, false);
    const done = applyLocalStatusChange(partial, outcome.requestPatch, 'done', 500);
    expect(done).toMatchObject({ status: 'completed', printedQuantity: 5 });
    expect(applyLocalStatusChange(done, { status: 'accepted' }, 'reprint', 600).printedQuantity).toBe(0);
    expect(() => printedQuantityPatch(partial, batch, 3)).toThrow('Le lot a changé');
  });

  it('conserve le devis et note les grammes indépendamment du décompte en stock', () => {
    const outcome = buildPrintOutcome(request, request, [
      { spoolId: 'black', grams: '14.2' },
      { spoolId: '', grams: '3' },
    ], 500, spools, true);

    expect(outcome.patches).toEqual([{ id: 'black', remainingGrams: 0 }]);
    expect(outcome.requestPatch).not.toHaveProperty('estimate');
    expect(outcome.requestPatch).not.toHaveProperty('order');
    expect(outcome.requestPatch).not.toHaveProperty('filamentUsed');
    expect(outcome.requestPatch).toEqual({
      status: 'accepted', printStartedAt: null, completedAt: null, failedAttempts: [{
        startedAt: 300, failedAt: 500, grams: 17.2,
        filamentUsed: [{ spoolId: 'black', spoolName: 'PLA noir', grams: 10 }],
      }],
    });
  });

  it('distingue la consommation inconnue de zéro et conserve l’historique', () => {
    const first = buildPrintOutcome(request, request, [{ grams: '' }], 500, spools, true).requestPatch;
    expect(first.failedAttempts[0].grams).toBeNull();
    const restarted = { ...request, failedAttempts: first.failedAttempts, printStartedAt: 600 };
    const second = buildPrintOutcome(restarted, restarted, [{ grams: '0' }], 800, spools, true).requestPatch;
    expect(second.failedAttempts.map(attempt => attempt.grams)).toEqual([null, 0]);
  });

  it('refuse de journaliser un échec depuis un ancien formulaire après le redémarrage', () => {
    expect(() => buildPrintOutcome({ ...request, printStartedAt: 700 }, request, [], 900, spools, true))
      .toThrow(expect.objectContaining({ code: 'request-changed' }));
  });

  it('une restitution après la fin rembourse uniquement la dernière tentative réussie', () => {
    const failure = buildPrintOutcome(request, request, [{ spoolId: 'black', grams: '3' }], 500, spools, true);
    const afterFailure = new Map([['black', { ...spools.get('black'), remainingGrams: 7 }]]);
    const restarted = { ...request, printStartedAt: 600, failedAttempts: failure.requestPatch.failedAttempts };
    const completion = buildPrintOutcome(restarted, restarted, [{ spoolId: 'black', grams: '4' }], 900, afterFailure, false);
    const afterCompletion = [{ ...spools.get('black'), remainingGrams: completion.patches[0].remainingGrams }];
    expect(computeRefunds(completion.requestPatch.filamentUsed, afterCompletion)).toEqual([{ id: 'black', remainingGrams: 7 }]);
  });
});
