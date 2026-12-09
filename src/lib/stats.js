// Statistiques du tableau de bord propriétaire, calculées à partir des demandes.
// Module pur (aucun accès réseau ni DOM) : facile à tester.
//
// Sources de données, de la plus fiable à la moins fiable :
//   durée   : completedAt − printStartedAt (réelle) → estimate.hours (estimée)
//   filament: filamentUsed (pesé à la clôture)       → estimate.grams (estimée)
//   revenus : estimate.total ; `paid` (coché par le propriétaire) sépare encaissé / à encaisser
// Beaucoup de demandes arrivent avec un simple lien, donc sans estimation : les
// totaux portent sur ce qui est connu, et `coverage` dit sur combien de demandes.

import { totalFilamentGrams } from './spools';
import { materialName } from '../constants/materials';

const HOUR = 3_600_000;
const isDone = (r) => r.status === 'completed' || r.status === 'picked_up';

const round1 = (n) => Math.round(n * 10) / 10;

// Durée d'impression d'une demande terminée, en heures, et si elle est mesurée.
function hoursOf(r) {
  if (r.printStartedAt && r.completedAt && r.completedAt > r.printStartedAt) {
    return { value: (r.completedAt - r.printStartedAt) / HOUR, measured: true };
  }
  const h = r.estimate?.hours;
  return typeof h === 'number' && h > 0 ? { value: h, measured: false } : null;
}

function gramsOf(r) {
  if (r.filamentUsed?.length) {
    const g = totalFilamentGrams(r.filamentUsed);
    if (g > 0) return { value: g, measured: true };
  }
  const g = r.estimate?.grams;
  return typeof g === 'number' && g > 0 ? { value: g, measured: false } : null;
}

const monthKey = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// `months` derniers mois (le mois en cours inclus), du plus ancien au plus récent.
function lastMonths(now, months) {
  const out = [];
  const base = new Date(now);
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    out.push({
      key: monthKey(d),
      label: d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''),
      year: d.getFullYear(),
      count: 0, grams: 0, hours: 0,
    });
  }
  return out;
}

export function computeStats(requests, now = Date.now(), { months = 6, topN = 5 } = {}) {
  const done = requests.filter(isDone);
  const count = (status) => requests.filter((r) => r.status === status).length;

  const accepted = requests.filter((r) =>
    ['accepted', 'printing', 'completed', 'picked_up'].includes(r.status)).length;
  const rejected = count('rejected');
  // Les annulations ne comptent pas : ce n'est pas une décision du propriétaire.
  const decided = accepted + rejected;

  let hours = 0; let hoursKnown = 0; let hoursMeasured = 0;
  let grams = 0; let gramsKnown = 0; let gramsMeasured = 0;
  let revenue = 0; let revenueKnown = 0;
  let paidRevenue = 0; let unpaidRevenue = 0;
  let leadSum = 0; let leadKnown = 0;

  const monthly = lastMonths(now, months);
  const monthIndex = new Map(monthly.map((m, i) => [m.key, i]));
  const byMaterial = new Map();
  const byPerson = new Map();

  for (const r of done) {
    const h = hoursOf(r);
    const g = gramsOf(r);
    if (h) { hours += h.value; hoursKnown++; if (h.measured) hoursMeasured++; }
    if (g) { grams += g.value; gramsKnown++; if (g.measured) gramsMeasured++; }
    if (typeof r.estimate?.total === 'number') {
      revenue += r.estimate.total; revenueKnown++;
      if (r.paid) paidRevenue += r.estimate.total; else unpaidRevenue += r.estimate.total;
    }
    if (r.completedAt && r.createdAt && r.completedAt > r.createdAt) {
      leadSum += r.completedAt - r.createdAt; leadKnown++;
    }

    const mi = monthIndex.get(monthKey(r.completedAt || r.createdAt));
    if (mi !== undefined) {
      monthly[mi].count += 1;
      monthly[mi].grams += g?.value || 0;
      monthly[mi].hours += h?.value || 0;
    }

    const mKey = r.material || 'autre';
    const m = byMaterial.get(mKey) || { key: mKey, name: materialName(mKey) || 'Autre', count: 0, grams: 0 };
    m.count += 1; m.grams += g?.value || 0;
    byMaterial.set(mKey, m);

    const pKey = r.ownerUid || `${r.firstName} ${r.lastName}`.trim().toLowerCase();
    const p = byPerson.get(pKey) || { key: pKey, name: `${r.firstName || ''} ${r.lastName || ''}`.trim() || 'Inconnu', count: 0, grams: 0 };
    p.count += 1; p.grams += g?.value || 0;
    byPerson.set(pKey, p);
  }

  const rank = (map) => [...map.values()]
    .map((x) => ({ ...x, grams: round1(x.grams) }))
    .sort((a, b) => b.count - a.count || b.grams - a.grams);

  return {
    totals: {
      requests: requests.length,
      completed: done.length,
      pending: count('pending'),
      rejected,
      cancelled: count('cancelled'),
      // Part des demandes tranchées par le propriétaire qui ont été acceptées (0..1), null si aucune.
      acceptanceRate: decided > 0 ? accepted / decided : null,
    },
    hours: round1(hours),
    grams: round1(grams),
    revenue: Math.round(revenue * 100) / 100,
    // Part encaissée (`paid` coché par le propriétaire) et part restant à encaisser.
    paidRevenue: Math.round(paidRevenue * 100) / 100,
    unpaidRevenue: Math.round(unpaidRevenue * 100) / 100,
    // Délai moyen création → fin, en heures. null tant qu'aucune demande n'a de completedAt.
    avgLeadTimeHours: leadKnown > 0 ? round1(leadSum / leadKnown / HOUR) : null,
    // Sur combien de demandes terminées chaque total repose (le reste n'a pas de donnée).
    coverage: {
      done: done.length,
      hours: hoursKnown, hoursMeasured,
      grams: gramsKnown, gramsMeasured,
      revenue: revenueKnown,
      leadTime: leadKnown,
    },
    monthly: monthly.map((m) => ({ ...m, grams: round1(m.grams), hours: round1(m.hours) })),
    byMaterial: rank(byMaterial),
    topRequesters: rank(byPerson).slice(0, topN),
  };
}
