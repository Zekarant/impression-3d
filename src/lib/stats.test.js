import { describe, it, expect } from 'vitest';
import { computeStats } from './stats';

const H = 3_600_000;
const NOW = new Date(2026, 5, 15, 12).getTime(); // 15 juin 2026

const req = (over = {}) => ({
  id: Math.random().toString(36).slice(2), status: 'completed', material: 'pla',
  firstName: 'Ada', lastName: 'Lovelace', ownerUid: 'u_ada',
  createdAt: NOW - 10 * 24 * H, ...over,
});

describe('computeStats', () => {
  it('file vide : tout à zéro, rien ne plante', () => {
    const s = computeStats([], NOW);
    expect(s.totals).toMatchObject({ requests: 0, completed: 0, acceptanceRate: null });
    expect(s.hours).toBe(0);
    expect(s.grams).toBe(0);
    expect(s.avgLeadTimeHours).toBeNull();
    expect(s.monthly).toHaveLength(6);
    expect(s.topRequesters).toEqual([]);
  });

  it('compte les statuts et le taux d\'acceptation (annulations exclues)', () => {
    const s = computeStats([
      req({ status: 'completed' }), req({ status: 'picked_up' }), req({ status: 'accepted' }),
      req({ status: 'rejected' }), req({ status: 'pending' }), req({ status: 'cancelled' }),
    ], NOW);
    expect(s.totals).toMatchObject({ requests: 6, completed: 2, pending: 1, rejected: 1, cancelled: 1 });
    expect(s.totals.acceptanceRate).toBeCloseTo(3 / 4, 8);
  });

  it('durée : mesurée (début → fin) en priorité, sinon estimée', () => {
    const s = computeStats([
      req({ printStartedAt: NOW - 5 * H, completedAt: NOW - 2 * H, estimate: { hours: 10 } }), // 3 h mesurées
      req({ estimate: { hours: 2 } }),                                                          // 2 h estimées
      req({}),                                                                                  // inconnue
    ], NOW);
    expect(s.hours).toBe(5);
    expect(s.coverage).toMatchObject({ done: 3, hours: 2, hoursMeasured: 1 });
  });

  it('filament : pesé (filamentUsed) en priorité, sinon estimé', () => {
    const s = computeStats([
      req({ filamentUsed: [{ grams: 20 }, { grams: 5.5 }], estimate: { grams: 99 } }),
      req({ estimate: { grams: 10 } }),
      req({}),
    ], NOW);
    expect(s.grams).toBe(35.5);
    expect(s.coverage).toMatchObject({ grams: 2, gramsMeasured: 1 });
  });

  it('revenus : seulement les estimations, avec le nombre de demandes concernées', () => {
    const s = computeStats([
      req({ estimate: { total: 4.5 } }), req({ estimate: { total: 5.25 } }), req({}),
      req({ status: 'accepted', estimate: { total: 100 } }), // pas encore terminée : ignorée
    ], NOW);
    expect(s.revenue).toBe(9.75);
    expect(s.coverage.revenue).toBe(2);
  });

  it('paiement : encaissé (paid) séparé du reste à encaisser', () => {
    const s = computeStats([
      req({ estimate: { total: 4.5 }, paid: true }),
      req({ estimate: { total: 5.25 } }),
      req({ estimate: { total: 10 }, paid: true }),
    ], NOW);
    expect(s.paidRevenue).toBe(14.5);
    expect(s.unpaidRevenue).toBe(5.25);
    expect(s.revenue).toBe(19.75);
  });

  it('délai moyen création → fin', () => {
    const s = computeStats([
      req({ createdAt: NOW - 10 * H, completedAt: NOW - 6 * H }),  // 4 h
      req({ createdAt: NOW - 20 * H, completedAt: NOW - 10 * H }), // 10 h
      req({}),                                                     // sans completedAt : ignorée
    ], NOW);
    expect(s.avgLeadTimeHours).toBe(7);
    expect(s.coverage.leadTime).toBe(2);
  });

  it('répartition mensuelle sur 6 mois, du plus ancien au plus récent', () => {
    const inMonth = (monthsAgo) => new Date(2026, 5 - monthsAgo, 10).getTime();
    const s = computeStats([
      req({ completedAt: inMonth(0), estimate: { grams: 10 } }),
      req({ completedAt: inMonth(0), estimate: { grams: 5 } }),
      req({ completedAt: inMonth(2), estimate: { grams: 7 } }),
      req({ completedAt: inMonth(9) }), // hors fenêtre
    ], NOW);
    expect(s.monthly.map((m) => m.key)).toEqual(
      ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'],
    );
    expect(s.monthly[5]).toMatchObject({ count: 2, grams: 15 });
    expect(s.monthly[3]).toMatchObject({ count: 1, grams: 7 });
    expect(s.monthly.reduce((n, m) => n + m.count, 0)).toBe(3);
  });

  it('retombe sur createdAt pour une demande terminée sans completedAt', () => {
    const s = computeStats([req({ createdAt: new Date(2026, 5, 2).getTime() })], NOW);
    expect(s.monthly[5].count).toBe(1);
  });

  it('classe les matériaux et les demandeurs les plus actifs', () => {
    const s = computeStats([
      req({ material: 'pla', estimate: { grams: 10 } }), req({ material: 'pla', estimate: { grams: 10 } }),
      req({ material: 'petg', estimate: { grams: 50 } }),
      req({ ownerUid: 'u_bob', firstName: 'Bob', lastName: 'Martin' }),
    ], NOW, { topN: 2 });
    expect(s.byMaterial.map((m) => [m.name, m.count])).toEqual([['PLA', 3], ['PETG', 1]]);
    expect(s.topRequesters).toHaveLength(2);
    expect(s.topRequesters[0]).toMatchObject({ name: 'Ada Lovelace', count: 3 });
  });

  it('ignore les demandes non terminées dans les totaux de production', () => {
    const s = computeStats([req({ status: 'printing', estimate: { hours: 9, grams: 90, total: 9 } })], NOW);
    expect(s.hours).toBe(0);
    expect(s.grams).toBe(0);
    expect(s.revenue).toBe(0);
  });
});