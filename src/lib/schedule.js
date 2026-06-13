// Estimation du planning de la file : à quelle date chaque demande validée
// devrait passer en impression, en cumulant les durées estimées des demandes
// qui la précèdent.
//
// Hypothèse simple : impression en continu (24/7). C'est volontairement
// indicatif — l'objectif est de donner un ordre de grandeur au demandeur.

export const DEFAULT_PRINT_HOURS = 3; // durée supposée si aucune estimation STL/3MF

// Durée estimée (heures) d'une demande. `estimate.hours` inclut déjà la quantité.
export const itemHours = (req) => {
  const h = req?.estimate?.hours;
  return typeof h === 'number' && h > 0 ? h : DEFAULT_PRINT_HOURS;
};

// Renvoie { [id]: { startAt, endAt } } (timestamps ms) pour les demandes
// `printing` et `accepted`, dans l'ordre de la file (ordre du tableau).
export function computeSchedule(requests, now) {
  const HOUR_MS = 3_600_000;
  const queue = requests.filter(r => r.status === 'printing' || r.status === 'accepted');
  const result = {};
  let cursor = now;

  for (const req of queue) {
    if (req.status === 'printing') {
      const totalMs = itemHours(req) * HOUR_MS;
      const elapsed = req.printStartedAt ? Math.max(0, now - req.printStartedAt) : 0;
      const remaining = Math.max(0, totalMs - elapsed);
      result[req.id] = { startAt: req.printStartedAt || now, endAt: cursor + remaining };
      cursor += remaining;
    } else {
      const durationMs = itemHours(req) * HOUR_MS;
      result[req.id] = { startAt: cursor, endAt: cursor + durationMs };
      cursor += durationMs;
    }
  }
  return result;
}
