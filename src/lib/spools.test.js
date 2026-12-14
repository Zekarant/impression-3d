import { describe, it, expect } from 'vitest';
import {
  isLow, suggestSpool, buildUsageRows, usageBySpool, computeDeductions, computeRefunds,
  formatFilamentUsed, totalFilamentGrams, buildStockForecast, quoteStockWarnings,
} from './spools';

const spool = (over = {}) => ({
  id: 's1', name: 'PLA noir', material: 'pla', colorHex: '#1a1a1a',
  totalGrams: 1000, remainingGrams: 500, ...over,
});

const SPOOLS = [
  spool({ id: 'plaBlack' }),
  spool({ id: 'petgBlack', name: 'PETG noir', material: 'petg', remainingGrams: 300 }),
  spool({ id: 'plaRed', name: 'PLA rouge', colorHex: '#dc2626', remainingGrams: 600 }),
];

describe('isLow', () => {
  it('alerte sous 80 g', () => {
    expect(isLow(spool({ remainingGrams: 80 }))).toBe(true);
    expect(isLow(spool({ remainingGrams: 81, totalGrams: 500 }))).toBe(false);
  });
  it('alerte sous 12 % du poids total', () => {
    expect(isLow(spool({ remainingGrams: 119, totalGrams: 1000 }))).toBe(true);
    expect(isLow(spool({ remainingGrams: 120, totalGrams: 1000 }))).toBe(false);
  });
});

describe('suggestSpool', () => {
  it('choisit la bobine de la bonne couleur', () => {
    expect(suggestSpool(SPOOLS, '#dc2626', 'pla')).toBe('plaRed');
  });
  it('préfère le même matériau à couleur égale', () => {
    expect(suggestSpool(SPOOLS, '#1a1a1a', 'petg')).toBe('petgBlack');
    expect(suggestSpool(SPOOLS, '#1a1a1a', 'pla')).toBe('plaBlack');
  });
  it('se rabat sur un autre matériau plutôt que rien', () => {
    expect(suggestSpool(SPOOLS, '#dc2626', 'petg')).toBe('plaRed');
  });
  it('ne propose rien pour « Au choix » ou une couleur absente du stock', () => {
    expect(suggestSpool(SPOOLS, null, 'pla')).toBe('');
    expect(suggestSpool(SPOOLS, '#2563eb', 'pla')).toBe('');
  });
  it('ignore les bobines vides', () => {
    expect(suggestSpool([spool({ remainingGrams: 0 })], '#1a1a1a', 'pla')).toBe('');
  });
});

describe('buildUsageRows', () => {
  const base = { material: 'pla', quantity: 1 };

  it('lien seul (pas d\'estimation) : bobine suggérée, poids à saisir', () => {
    const rows = buildUsageRows({ ...base, colorType: 'mono', color: { name: 'Noir', hex: '#1a1a1a' }, estimate: null }, SPOOLS);
    expect(rows).toEqual([{ label: 'Noir', hex: '#1a1a1a', spoolId: 'plaBlack', grams: '' }]);
  });

  it('« Au choix » : une ligne sans couleur ni bobine', () => {
    const rows = buildUsageRows({ ...base, colorType: 'mono', color: { name: 'Au choix', hex: null } }, SPOOLS);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ label: 'Au choix', spoolId: '', grams: '' });
  });

  it('mono avec estimation : poids prérempli', () => {
    const rows = buildUsageRows(
      { ...base, quantity: 2, colorType: 'mono', color: { name: 'Noir', hex: '#1a1a1a' }, estimate: { grams: 40 } },
      SPOOLS,
    );
    expect(rows[0].grams).toBe(40);
  });

  it('multi avec poids par filament : une ligne par couleur, × quantité', () => {
    const rows = buildUsageRows({
      ...base, quantity: 2, colorType: 'multi',
      colors: [{ name: 'Noir', hex: '#1a1a1a' }, { name: 'Rouge', hex: '#dc2626' }],
      estimate: { grams: 30, perFilament: [10, 5] },
    }, SPOOLS);
    expect(rows.map((r) => [r.spoolId, r.grams])).toEqual([['plaBlack', 20], ['plaRed', 10]]);
  });

  it('multi sans détail par filament : ne devine pas la répartition', () => {
    const rows = buildUsageRows({
      ...base, colorType: 'multi',
      colors: [{ name: 'Noir', hex: '#1a1a1a' }, { name: 'Rouge', hex: '#dc2626' }],
      estimate: { grams: 30 },
    }, SPOOLS);
    expect(rows.map((r) => r.grams)).toEqual(['', '']);
  });

  it('ignore les filaments inutilisés (0 g) du slicer', () => {
    const rows = buildUsageRows({
      ...base, colorType: 'multi',
      colors: [{ name: 'Noir', hex: '#1a1a1a' }, { name: 'Rouge', hex: '#dc2626' }],
      estimate: { perFilament: [10, 5, 0, 0] },
    }, SPOOLS);
    expect(rows.map((r) => r.grams)).toEqual([10, 5]);
  });
});

describe('buildUsageRows depuis le devis', () => {
  const black = { name: 'Noir', hex: '#1a1a1a' };
  const red = { name: 'Rouge', hex: '#dc2626' };
  const request = (estimate, over = {}) => ({
    material: 'pla', quantity: 2, colorType: 'multi', colors: [black, red],
    estimate: { source: 'quote', total: 5, ...estimate }, ...over,
  });

  it('reprend les lignes du devis (totaux de la demande) et propose les bobines', () => {
    const rows = buildUsageRows(request({ breakdown: { filaments: [
      { label: 'Noir', hex: '#1a1a1a', material: 'pla', grams: 42.5 },
      { label: 'Rouge', hex: null, material: 'pla', grams: 12 },
      { label: 'Vide', hex: null, material: 'pla', grams: 0 },
    ] } }), SPOOLS);
    expect(rows).toEqual([
      { source: 'quote', unassigned: false, label: 'Noir', hex: '#1a1a1a', material: 'pla', spoolId: 'plaBlack', grams: 42.5 },
      { source: 'quote', unassigned: false, label: 'Rouge', hex: '#dc2626', material: 'pla', spoolId: 'plaRed', grams: 12 },
    ]);
  });

  it('sans couleur, retrouve une bobine du même nom et du même matériau', () => {
    const rows = buildUsageRows(request({ breakdown: { filaments: [
      { label: '  pla ROUGE ', hex: null, material: 'pla', grams: 8 },
    ] } }, { colorType: 'mono', colors: [], color: null }), SPOOLS);
    expect(rows[0]).toMatchObject({ label: '  pla ROUGE ', hex: null, spoolId: 'plaRed', grams: 8 });
  });

  it('anciens devis : lit le G-code, associe les couleurs et garde le reste non attribué', () => {
    const rows = buildUsageRows(request({
      grams: 30,
      gcode: { perFilament: [10, 15, 0], filamentColors: ['#1A1A1AFF', null, null] },
    }), SPOOLS);
    expect(rows.map(row => [row.label, row.spoolId, row.grams, row.unassigned])).toEqual([
      ['Noir', 'plaBlack', 10, false],
      ['Rouge', 'plaRed', 15, false],
      ['Filament restant', '', 5, true],
    ]);
  });

  it('ignore un G-code incohérent et revient au calcul par exemplaire', () => {
    const rows = buildUsageRows(request({ grams: 10, perFilament: [3, 2], gcode: { perFilament: [10, 15] } }), SPOOLS);
    expect(rows.map(row => [row.source, row.grams])).toEqual([[undefined, 6], [undefined, 4]]);
  });

  it('pour un échec, ne reprend pas les poids du devis', () => {
    const rows = buildUsageRows(request({ breakdown: { filaments: [{ label: 'Noir', hex: '#1a1a1a', grams: 40 }] } }), SPOOLS, { fromQuote: false });
    expect(rows.every(row => row.source === undefined)).toBe(true);
  });
});

describe('quoteStockWarnings', () => {
  const quote = (filaments) => ({ source: 'quote', total: 5, grams: 1, breakdown: { filaments } });
  const request = { id: 'new', material: 'pla', quantity: 1, colorType: 'mono', color: { name: 'Noir', hex: '#1a1a1a' } };
  const black = grams => ({ label: 'Noir', hex: '#1a1a1a', material: 'pla', grams });

  it('ne signale rien quand le stock suffit, ou sans bobines', () => {
    expect(quoteStockWarnings(request, quote([black(400)]), SPOOLS)).toEqual([]);
    expect(quoteStockWarnings(request, quote([black(9000)]), [])).toEqual([]);
    expect(quoteStockWarnings(request, null, SPOOLS)).toEqual([]);
  });

  it('déduit ce que réservent les autres demandes en cours', () => {
    const others = [
      { ...request, id: 'queued', status: 'accepted', estimate: quote([black(300)]) },
      { ...request, id: 'done', status: 'completed', estimate: quote([black(300)]) },
      { ...request, id: 'counted', status: 'printing', filamentUsed: [{ spoolId: 'plaBlack', grams: 300 }], estimate: quote([black(300)]) },
      { ...request, id: 'new', status: 'pending', estimate: quote([black(300)]) },
    ];
    expect(quoteStockWarnings(request, quote([black(250)]), SPOOLS, others)).toEqual([
      { kind: 'short', spoolName: 'PLA noir', needed: 250, available: 200 },
    ]);
  });

  it('signale une couleur sans bobine', () => {
    expect(quoteStockWarnings(request, quote([{ label: 'Bleu', hex: '#2563eb', material: 'pla', grams: 20 }]), SPOOLS))
      .toEqual([{ kind: 'missing', label: 'Bleu' }]);
  });

  it('utilise le même disponible dans le devis que dans le stock et exclut le devis révisé', () => {
    const spools = [spool({ id: 'plaBlack', remainingGrams: 420 })];
    const requests = [
      { ...request, id: 'active', status: 'accepted', estimate: quote([black(310)]) },
      { ...request, status: 'quoted', estimate: quote([black(20)]) },
    ];
    expect(buildStockForecast(spools, requests).bySpool.get('plaBlack'))
      .toEqual({ onHand: 420, planned: 330, available: 90, shortage: 0 });
    const forecast = buildStockForecast(spools, requests, request.id);
    expect(forecast.bySpool.get('plaBlack')).toEqual({ onHand: 420, planned: 310, available: 110, shortage: 0 });
    expect(quoteStockWarnings(request, quote([black(150)]), spools, requests, forecast)).toEqual([
      { kind: 'short', spoolName: 'PLA noir', needed: 150, available: 110 },
    ]);
  });

  it('conserve les besoins d’une bobine vide et signale les quantités sans affectation', () => {
    const spools = [spool({ id: 'plaBlack', remainingGrams: 0 }), SPOOLS[1]];
    const estimates = [
      quote([black(30), { label: 'Purge', grams: 5, unassigned: true }]),
      { source: 'quote', grams: 10 },
      { source: 'quote', grams: 0 },
    ];
    const forecast = buildStockForecast(spools, estimates.map((estimate, i) => ({
      ...request, id: String(i), status: 'printing', estimate,
      ...(i === 1 && { material: 'pla', color: { name: 'Rouge', hex: '#dc2626' } }),
    })));
    expect(forecast.bySpool.get('plaBlack')).toEqual({ onHand: 0, planned: 30, available: 0, shortage: 30 });
    expect(forecast.bySpool.get('petgBlack').planned).toBe(0);
    expect(forecast).toMatchObject({ unassigned: 15, withoutWeight: 1 });
    expect(quoteStockWarnings(request, quote([black(12)]), spools, [], forecast)).toEqual([
      { kind: 'short', spoolName: 'PLA noir', needed: 12, available: 0 },
    ]);
  });

  it('libère la prévision après le décompte physique', () => {
    const spools = [spool({ id: 'plaBlack', remainingGrams: 420 })];
    const active = { ...request, status: 'printing', estimate: quote([black(310)]) };
    const { patches, used } = computeDeductions([{ spoolId: 'plaBlack', grams: 300 }], spools);
    expect(buildStockForecast([{ ...spools[0], ...patches[0] }], [{ ...active, status: 'completed', filamentUsed: used }]).bySpool
      .get('plaBlack')).toEqual({ onHand: 120, planned: 0, available: 120, shortage: 0 });
  });

  it('conserve les centièmes connus même pour un ancien devis mono sans détail', () => {
    const active = { ...request, status: 'accepted', estimate: { source: 'quote', grams: 20.04 } };
    const forecast = buildStockForecast(SPOOLS, [active]);
    expect(forecast.bySpool.get('plaBlack').planned).toBe(20.04);
    expect(forecast.unassigned).toBe(0);
    expect(buildUsageRows(active, SPOOLS)[0].grams).toBe(20);
  });
});

describe('usageBySpool', () => {
  it('additionne les grammes par bobine et ignore les lignes vides', () => {
    expect([...usageBySpool([
      { spoolId: 'plaBlack', grams: '12.5' }, { spoolId: 'plaBlack', grams: 7.5 },
      { spoolId: 'plaRed', grams: 0 }, { spoolId: '', grams: 3 },
    ])]).toEqual([['plaBlack', 20]]);
  });
});

describe('computeDeductions', () => {
  it('retire le poids de la bonne bobine et mémorise ce qui a été retiré', () => {
    const { patches, used } = computeDeductions([{ spoolId: 'plaBlack', grams: '20' }], SPOOLS);
    expect(patches).toEqual([{ id: 'plaBlack', remainingGrams: 480 }]);
    expect(used).toEqual([{ spoolId: 'plaBlack', spoolName: 'PLA noir', grams: 20 }]);
  });

  it('regroupe deux lignes sur la même bobine', () => {
    const { patches, used } = computeDeductions(
      [{ spoolId: 'plaBlack', grams: 20 }, { spoolId: 'plaBlack', grams: 5 }], SPOOLS,
    );
    expect(patches).toEqual([{ id: 'plaBlack', remainingGrams: 475 }]);
    expect(used[0].grams).toBe(25);
  });

  it('ne descend jamais sous 0 et ne mémorise que ce qui était disponible', () => {
    const { patches, used } = computeDeductions([{ spoolId: 'petgBlack', grams: 1000 }], SPOOLS);
    expect(patches[0].remainingGrams).toBe(0);
    expect(used[0].grams).toBe(300);
  });

  it('ignore les lignes sans bobine, sans poids ou avec bobine inconnue', () => {
    const { patches, used } = computeDeductions([
      { spoolId: '', grams: 10 }, { spoolId: 'plaBlack', grams: '' },
      { spoolId: 'plaBlack', grams: 0 }, { spoolId: 'ghost', grams: 10 },
    ], SPOOLS);
    expect(patches).toEqual([]);
    expect(used).toEqual([]);
  });
});

describe('computeRefunds', () => {
  it('rend le filament retiré', () => {
    const used = [{ spoolId: 'plaBlack', spoolName: 'PLA noir', grams: 20 }];
    expect(computeRefunds(used, SPOOLS)).toEqual([{ id: 'plaBlack', remainingGrams: 520 }]);
  });
  it('ne dépasse pas le poids total de la bobine', () => {
    const used = [{ spoolId: 'plaBlack', spoolName: 'x', grams: 900 }];
    expect(computeRefunds(used, SPOOLS)[0].remainingGrams).toBe(1000);
  });
  it('ignore une bobine supprimée entre-temps, et un historique vide', () => {
    expect(computeRefunds([{ spoolId: 'ghost', grams: 5 }], SPOOLS)).toEqual([]);
    expect(computeRefunds(undefined, SPOOLS)).toEqual([]);
  });
  it('déduction puis restitution : retour à l\'état initial', () => {
    const { patches, used } = computeDeductions([{ spoolId: 'plaBlack', grams: 33.3 }], SPOOLS);
    const after = SPOOLS.map((s) => (s.id === 'plaBlack' ? { ...s, remainingGrams: patches[0].remainingGrams } : s));
    expect(computeRefunds(used, after)[0].remainingGrams).toBe(500);
  });
});

describe('formatFilamentUsed / totalFilamentGrams', () => {
  const used = [
    { spoolId: 'a', spoolName: 'PLA noir', grams: 20 },
    { spoolId: 'c', spoolName: 'PLA rouge', grams: 5.5 },
  ];
  it('formate une ou plusieurs bobines', () => {
    expect(formatFilamentUsed([used[0]])).toBe('20 g · PLA noir');
    expect(formatFilamentUsed(used)).toBe('20 g · PLA noir + 5,5 g · PLA rouge');
  });
  it('renvoie une chaîne vide sans historique', () => {
    expect(formatFilamentUsed(undefined)).toBe('');
    expect(formatFilamentUsed([])).toBe('');
  });
  it('additionne les grammes', () => {
    expect(totalFilamentGrams(used)).toBe(25.5);
    expect(totalFilamentGrams(undefined)).toBe(0);
  });
});
