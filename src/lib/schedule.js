import { queueOrder } from './queue-order.js';
import { printEstimate } from './quote-order.js';

// Estimation du planning de la file : à quelle date chaque demande validée
// devrait passer en impression, en cumulant les durées estimées des demandes
// qui la précèdent.
//
// Hypothèse simple : impression en continu (24/7). C'est volontairement
// indicatif — l'objectif est de donner un ordre de grandeur au demandeur.

export const DEFAULT_PRINT_HOURS = 3; // durée supposée si aucune estimation STL/3MF

export function activeQueuePause(until, now) {
  return Number.isSafeInteger(until) && until > now && until <= 8_640_000_000_000_000 ? until : null;
}

export function assertQueueCanStart(until, now) {
  if (activeQueuePause(until, now)) {
    const error = new Error('La file est en pause. Reprends-la pour lancer une impression.');
    error.code = 'queue-paused';
    throw error;
  }
}

// Seuls les champs nécessaires au planning peuvent quitter la demande privée.
// Les bornes et les valeurs nulles correspondent à la projection Firestore.
export function publicQueueFields(req) {
  const active = req.status === 'accepted' || req.status === 'printing';
  const hours = printEstimate(req)?.hours;
  const started = req.printStartedAt;
  return {
    status: req.status,
    order: queueOrder(req.order),
    durationHours: active && Number.isFinite(hours) && hours > 0 && hours <= 10_000 ? hours : null,
    printStartedAt: req.status === 'printing' && Number.isFinite(started) && started > 0 && started <= 4_102_444_800_000
      ? started : null,
    ...(active && req.urgent === true ? { urgent: true } : {}),
  };
}

// Durée estimée (heures) d'une demande. `estimate.hours` inclut déjà la quantité.
export const itemHours = (req) => {
  const h = req?.durationHours ?? printEstimate(req)?.hours;
  return typeof h === 'number' && h > 0 ? h : DEFAULT_PRINT_HOURS;
};

// Renvoie { [id]: { startAt, endAt } } (timestamps ms) pour les demandes
// `printing` conserve sa progression, puis `accepted` suit la file.
export function computeSchedule(requests, now, queuePausedUntil) {
  const HOUR_MS = 3_600_000;
  const result = {};
  let cursor = now;

  for (const req of requests.filter(r => r.status === 'printing')) {
    const elapsed = req.printStartedAt ? Math.max(0, now - req.printStartedAt) : 0;
    const remaining = Math.max(0, itemHours(req) * HOUR_MS - elapsed);
    result[req.id] = { startAt: req.printStartedAt || now, endAt: cursor + remaining };
    cursor += remaining;
  }
  cursor = Math.max(cursor, activeQueuePause(queuePausedUntil, now) ?? now);

  for (const req of requests.filter(r => r.status === 'accepted')) {
    const endAt = cursor + itemHours(req) * HOUR_MS;
    result[req.id] = { startAt: cursor, endAt };
    cursor = endAt;
  }
  return result;
}
