import { officialQuote, printEstimate } from './quote-order.js';
// Statistiques du tableau de bord propriétaire, calculées à partir des demandes.
// Module pur (aucun accès réseau ni DOM) : facile à tester.
//
// Sources de données, de la plus fiable à la moins fiable :
//   durée   : completedAt − printStartedAt (réelle) → estimate.hours (estimée)
//   filament: filamentUsed (pesé à la clôture)       → estimate.grams (estimée)
//   paiements : montant encaissé enregistré à la date du règlement
// Beaucoup de demandes arrivent avec un simple lien, donc sans estimation : les
// totaux portent sur ce qui est connu, et `coverage` dit sur combien de demandes.

import { totalFilamentGrams } from './spools';
import { materialName } from '../constants/materials';
import { dateRange, localDay } from './local-date';
import { paidAmount } from './payments';

const HOUR = 3_600_000;
const isDone = (r) => r.status === 'completed' || r.status === 'picked_up';

const round1 = (n) => Math.round(n * 10) / 10;

// Durée d'impression d'une demande terminée, en heures, et si elle est mesurée.
function hoursOf(r) {
  if (Number.isFinite(r.printStartedAt) && r.printStartedAt > 0 && Number.isFinite(r.completedAt) && r.completedAt > r.printStartedAt) {
    return { value: (r.completedAt - r.printStartedAt) / HOUR, measured: true };
  }
  const h = printEstimate(r)?.hours;
  return Number.isFinite(h) && h > 0 ? { value: h, measured: false } : null;
}

function gramsOf(r) {
  if (r.filamentUsed?.length) {
    const g = totalFilamentGrams(r.filamentUsed);
    if (g > 0) return { value: g, measured: true };
  }
  const g = printEstimate(r)?.grams;
  return Number.isFinite(g) && g > 0 ? { value: g, measured: false } : null;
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
      count: 0, grams: 0, hours: 0, paid: 0, ratingSum: 0, ratings: 0,
    });
  }
  return out;
}

function monthsForPeriod(now, months, from, to) {
  const start = from ? new Date(`${from}T12:00:00`) : null;
  const end = to ? new Date(`${to}T12:00:00`) : new Date(Math.max(now, start?.getTime() ?? 0));
  const span = start ? (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1 : months;
  return lastMonths(end, Math.max(0, Math.min(months, span)));
}

// `reviews` : notes publiées [{ rating, publishedAt }] (moyenne et évolution).
export function computeStats(requests, now = Date.now(), { months = 6, topN = 5, from = '', to = '', reviews = [] } = {}) {
  const range = dateRange(from, to);
  const finishDay = r => localDay(r.completedAt) || localDay(r.createdAt);
  const done = requests.filter(r => isDone(r) && range.includes(finishDay(r)));
  const submitted = range.active ? requests.filter(r => range.includes(localDay(r.createdAt))) : requests;
  const count = (status) => submitted.filter((r) => r.status === status).length;

  const accepted = submitted.filter((r) =>
    ['accepted', 'printing', 'completed', 'picked_up'].includes(r.status)).length;
  const rejected = count('rejected');
  // Les annulations ne comptent pas : ce n'est pas une décision du propriétaire.
  const decided = accepted + rejected;

  let hours = 0; let hoursKnown = 0; let hoursMeasured = 0;
  let grams = 0; let gramsKnown = 0; let gramsMeasured = 0;
  let revenue = 0; let revenueKnown = 0;
  let paidCents = 0; let unpaidRevenue = 0; let payments = 0; let undatedPayments = 0;
  let leadSum = 0; let leadKnown = 0;
  let failedHours = 0; let failedGrams = 0; let failedCount = 0;
  let pickupSum = 0; let pickupKnown = 0;
  let ratingSum = 0; let ratingCount = 0;
  const bySpool = new Map();

  const monthly = range.invalid ? [] : monthsForPeriod(now, months, from, to);
  const monthIndex = new Map(monthly.map(m => [m.key, m]));
  const byMaterial = new Map();
  const byPerson = new Map();

  for (const r of done) {
    const h = hoursOf(r);
    const g = gramsOf(r);
    if (h) { hours += h.value; hoursKnown++; if (h.measured) hoursMeasured++; }
    if (g) { grams += g.value; gramsKnown++; if (g.measured) gramsMeasured++; }
    const total = officialQuote(r)?.total ?? paidAmount(r);
    if (Number.isFinite(total)) {
      revenue += total; revenueKnown++;
      if (!r.paid) unpaidRevenue += total;
    }
    if (r.completedAt && r.createdAt && r.completedAt > r.createdAt) {
      leadSum += r.completedAt - r.createdAt; leadKnown++;
    }
    if (r.status === 'picked_up' && r.completedAt && r.pickedUpAt > r.completedAt) {
      pickupSum += r.pickedUpAt - r.completedAt; pickupKnown++;
    }
    // Filament pesé par bobine (couleur) : seulement les consommations enregistrées.
    for (const used of r.filamentUsed ?? []) {
      const grams = Number(used.grams);
      if (!(grams > 0)) continue;
      const key = used.spoolId || used.spoolName || 'inconnue';
      const spool = bySpool.get(key) || { key, name: used.spoolName || 'Bobine supprimée', count: 0, grams: 0 };
      spool.count += 1; spool.grams += grams;
      bySpool.set(key, spool);
    }

    const month = monthIndex.get(finishDay(r).slice(0, 7));
    if (month) {
      month.count += 1;
      month.grams += g?.value || 0;
      month.hours += h?.value || 0;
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

  for (const r of requests) {
    const amount = paidAmount(r);
    if (amount !== null) {
      const day = localDay(r.paidAt);
      if (!day) undatedPayments++;
      if (range.includes(day)) {
        paidCents += Math.round(amount * 100); payments++;
        const month = day && monthIndex.get(day.slice(0, 7));
        if (month) month.paid += Math.round(amount * 100);
      }
    }

    for (const attempt of r.failedAttempts ?? []) {
      const day = localDay(attempt.failedAt);
      if (!range.includes(day)) continue;
      const h = hoursOf({ printStartedAt: attempt.startedAt, completedAt: attempt.failedAt })?.value ?? 0;
      const g = Number.isFinite(attempt.grams) && attempt.grams >= 0
        ? attempt.grams : totalFilamentGrams(attempt.filamentUsed);
      failedHours += h;
      failedGrams += g;
      failedCount += 1;
      const month = monthIndex.get(day.slice(0, 7));
      if (month) { month.hours += h; month.grams += g; }
    }
  }

  for (const review of reviews) {
    const day = localDay(review.publishedAt);
    if (!Number.isInteger(review.rating) || !day || !range.includes(day)) continue;
    ratingSum += review.rating; ratingCount++;
    const month = monthIndex.get(day.slice(0, 7));
    if (month) { month.ratingSum += review.rating; month.ratings++; }
  }

  const rank = (map) => [...map.values()]
    .map((x) => ({ ...x, grams: round1(x.grams) }))
    .sort((a, b) => b.count - a.count || b.grams - a.grams);
  const attempts = done.length + failedCount;

  return {
    totals: {
      requests: submitted.length,
      completed: done.length,
      pending: count('pending'),
      rejected,
      cancelled: count('cancelled'),
      // Part des demandes tranchées par le propriétaire qui ont été acceptées (0..1), null si aucune.
      acceptanceRate: decided > 0 ? accepted / decided : null,
    },
    hours: round1(hours + failedHours),
    grams: round1(grams + failedGrams),
    failedHours: round1(failedHours),
    failedGrams: round1(failedGrams),
    revenue: Math.round(revenue * 100) / 100,
    // Part encaissée (`paid` coché par le propriétaire) et part restant à encaisser.
    paidRevenue: paidCents / 100,
    unpaidRevenue: Math.round(unpaidRevenue * 100) / 100,
    // Délai moyen création → fin, en heures. null tant qu'aucune demande n'a de completedAt.
    avgLeadTimeHours: leadKnown > 0 ? round1(leadSum / leadKnown / HOUR) : null,
    // Délai moyen fin d'impression → retrait, en heures (retraits datés seulement).
    avgPickupHours: pickupKnown > 0 ? round1(pickupSum / pickupKnown / HOUR) : null,
    // Tentatives échouées sur l'ensemble des tentatives (réussies + échouées), 0..1.
    failures: failedCount,
    failureRate: attempts > 0 ? failedCount / attempts : null,
    // Note moyenne des avis publiés sur la période.
    rating: ratingCount > 0 ? { average: Math.round(ratingSum / ratingCount * 10) / 10, count: ratingCount } : null,
    // Sur combien de demandes terminées chaque total repose (le reste n'a pas de donnée).
    coverage: {
      done: done.length,
      hours: hoursKnown, hoursMeasured,
      grams: gramsKnown, gramsMeasured,
      revenue: revenueKnown,
      leadTime: leadKnown,
      pickup: pickupKnown,
      payments,
      undatedPayments,
    },
    monthly: monthly.map(({ ratingSum: sum, ratings, paid, ...m }) => ({
      ...m, grams: round1(m.grams), hours: round1(m.hours), paid: paid / 100,
      rating: ratings > 0 ? Math.round(sum / ratings * 10) / 10 : null,
    })),
    byMaterial: rank(byMaterial),
    bySpool: [...bySpool.values()].map(x => ({ ...x, grams: round1(x.grams) }))
      .sort((a, b) => b.grams - a.grams || b.count - a.count),
    topRequesters: rank(byPerson).slice(0, topN),
  };
}
