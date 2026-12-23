const DAY_MS = 86_400_000;
export const CLOSED_REQUEST_STATUSES = ['picked_up', 'cancelled', 'rejected'];

function timestamp(value) {
  const ms = typeof value?.toMillis === 'function' ? value.toMillis() : value;
  return Number.isFinite(ms) && ms > 0 && ms < 4_102_444_800_000 ? ms : null;
}

// Une facture se conserve 10 ans à compter de la clôture de l'exercice (31 décembre).
// Même limite que invoiceLocked() dans firestore.rules.
const invoiceKeptUntil = issuedAt => Date.UTC(new Date(issuedAt).getUTCFullYear() + 11, 0, 1);

export function invoiceLocked(request, now = Date.now()) {
  if (!request.invoice) return false;
  const issuedAt = timestamp(request.invoice.issuedAt);
  return issuedAt === null || now < invoiceKeptUntil(issuedAt);
}

export function assertInvoiceUnlocked(request) {
  if (!invoiceLocked(request)) return;
  throw Object.assign(new Error('Cette demande porte une facture à conserver 10 ans.'), { code: 'invoice-locked' });
}

export function retentionDecision(request, audit, now = Date.now()) {
  if (request.retentionCleanup) return { action: request.retentionCleanup, dueAt: now, retry: true };

  const { status } = request;
  if (['pending', 'quoted'].includes(status)) {
    const lastActivity = Math.max(timestamp(request.createdAt) ?? 0, timestamp(request.quotedAt) ?? 0,
      timestamp(request.lastMessage?.sentAt) ?? 0);
    return lastActivity ? { action: 'review', dueAt: lastActivity + 90 * DAY_MS } : null;
  }
  if (!CLOSED_REQUEST_STATUSES.includes(status)) return null;

  const changedAt = audit?.to === status ? timestamp(audit.changedAt) : null;
  const closedAt = changedAt ?? (status === 'picked_up' ? timestamp(request.pickedUpAt) : null);
  if (!closedAt || closedAt > now) return { action: 'unknown', dueAt: null };

  const lastActivity = Math.max(closedAt, timestamp(request.lastMessage?.sentAt) ?? 0);
  if (status !== 'picked_up') return { action: 'request', dueAt: lastActivity + 90 * DAY_MS };

  // Une demande facturée garde sa facture 10 ans (obligation comptable) ;
  // ses détails (fichier, lien, messages) sont purgés comme les autres.
  const anniversary = new Date(closedAt);
  const month = anniversary.getUTCMonth();
  anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
  if (anniversary.getUTCMonth() !== month) anniversary.setUTCDate(0);
  const expiresAt = request.invoice
    ? invoiceKeptUntil(timestamp(request.invoice.issuedAt) ?? closedAt)
    : anniversary.getTime();
  if (now >= expiresAt || request.detailsPurgedAt) return { action: 'request', dueAt: expiresAt };
  return { action: 'details', dueAt: closedAt + 90 * DAY_MS };
}
