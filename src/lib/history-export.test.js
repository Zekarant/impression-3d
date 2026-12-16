import { describe, expect, it } from 'vitest';
import { buildHistoryReport, serializeHistoryCsv } from './history-export';

const date = (day, hour = 12) => new Date(2026, 11, day, hour).getTime();
const request = (id, fields = {}) => ({ id, status: 'completed', createdAt: date(1), ...fields });

describe('buildHistoryReport', () => {
  it('filtre sur la date locale, bornes incluses et fin d’impression en priorité', () => {
    const records = [
      request('avant', { completedAt: date(1, 23) }),
      request('debut', { completedAt: date(2, 0) }),
      request('fin', { status: 'picked_up', completedAt: date(3, 23) }),
      request('apres', { completedAt: date(4, 0) }),
      request('ancien', { status: 'picked_up', createdAt: date(2) }),
      request('annule', { status: 'cancelled', createdAt: date(3) }),
      request('en-cours', { status: 'printing', createdAt: date(3) }),
    ];
    const ids = report => report.rows.map(row => row.request.id);

    expect(ids(buildHistoryReport(records, '2026-12-02', '2026-12-03'))).toEqual(['annule', 'fin', 'ancien', 'debut']);
    expect(ids(buildHistoryReport(records, '2026-12-04'))).toEqual(['apres']);
    expect(ids(buildHistoryReport(records, '', '2026-12-01'))).toEqual(['avant']);
  });

  it('cumule les paiements des pièces terminées ou récupérées au centime', () => {
    const records = [
      request('payee', { paid: true, estimate: { total: 0.1 } }),
      request('recuperee', { status: 'picked_up', paid: true, estimate: { total: 0.2 } }),
      request('a-regler', { status: 'picked_up', quote: { total: 9.95 }, estimate: { total: 1 } }),
      request('annulee', { status: 'cancelled', estimate: { total: 100 } }),
      request('sans-prix'),
      request('encore-en-file', { status: 'accepted', paid: true, estimate: { total: 100 } }),
    ];
    const report = buildHistoryReport(records);
    expect(report).toMatchObject({ paidCents: 30, dueCents: 995, totalCount: 5 });
    expect(report.rows.find(row => row.request.id === 'annulee')).toMatchObject({ paid: null, due: null });
    expect(report.rows.find(row => row.request.id === 'sans-prix')).toMatchObject({ amount: null, due: null });
  });

  it('signale une période inversée sans fournir de lignes ni de totaux', () => {
    const report = buildHistoryReport([request('terminee')], '2026-12-10', '2026-12-01');
    expect(report).toMatchObject({ invalidRange: true, rows: [], paidCents: 0, dueCents: 0, totalCount: 1 });
  });
});

describe('serializeHistoryCsv', () => {
  it('échappe les textes, neutralise les formules et omet les e-mails et les fichiers', () => {
    const record = request('r1', {
      partName: '=SOMME(1;2) "pièce"\nligne 2',
      firstName: '  +A',
      lastName: 'Épron',
      ownerEmail: 'adresse-privée@example.org',
      file: { name: 'fichier-privé.stl' },
      material: 'petg',
      paid: true,
      paidAt: date(4),
      estimate: { total: 12.5 },
    });
    const csv = serializeHistoryCsv(buildHistoryReport([record]).rows);
    expect(csv.startsWith('\uFEFF"Référence";"Pièce"')).toBe(true);
    expect(csv).toContain('"\'=SOMME(1;2) ""pièce""\nligne 2"');
    expect(csv).toContain('"\'  +A Épron"');
    expect(csv).toContain('"PETG"');
    expect(csv).toContain('"2026-12-04";"12,50";"12,50";"0,00"\r\n');
    expect(csv).not.toContain(record.ownerEmail);
    expect(csv).not.toContain(record.file.name);
  });
});
