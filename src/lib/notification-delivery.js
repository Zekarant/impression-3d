export const notificationEvents = {
  quote_sent: { status: 'quoted', label: 'Devis disponible' },
  printing: { status: 'printing', label: 'Impression lancée' },
  ready: { status: 'completed', label: 'Pièce prête' },
  rejected: { status: 'rejected', label: 'Demande refusée' },
  picked_up: { status: 'picked_up', label: 'Pièce récupérée' },
};

export function notificationVersion(request, event) {
  const date = {
    quote_sent: request.quotedAt,
    printing: request.printStartedAt,
    ready: request.completedAt,
    picked_up: request.pickedUpAt,
  }[event];
  return `${request.lastStatusChangeId ?? 'legacy'}:${Number.isFinite(date) ? date : 0}`;
}

export function canRetryDelivery(request, entry) {
  return entry.status === 'failed' && notificationEvents[entry.event]?.status === request.status
    && entry.version === notificationVersion(request, entry.event);
}
