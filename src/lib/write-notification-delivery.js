import { randomUUID } from 'node:crypto';

const storageUnavailable = 'journal_unavailable';

function writeEntry(url, headers, entry, updateTime) {
  const endpoint = new URL(url);
  const name = endpoint.pathname.slice('/v1/'.length);
  endpoint.pathname = `${endpoint.pathname.split('/documents/')[0]}/documents:commit`;
  const fields = Object.fromEntries(Object.entries(entry).map(([field, value]) => [
    field, field === 'attemptedAt' ? { timestampValue: value } : { stringValue: value },
  ]));
  return fetch(endpoint.href, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writes: [{
        update: { name, fields },
        currentDocument: updateTime ? { updateTime } : { exists: false },
      }],
    }),
  });
}

// Reserves an alert to the owner that the requester triggers (new request, quote
// answer, feedback). The document is created with the requester's token and the
// rules forbid changing or deleting it, so the alert goes out once across all
// server instances. Returns 'reserved', 'duplicate' or 'unavailable'.
export async function reserveOwnerAlert({ requestUrl, headers, event, key }) {
  const url = `${requestUrl}/ownerAlerts/${key}`;
  try {
    const created = await writeEntry(url, headers, { event });
    if (created.ok) return 'reserved';
    const code = (await created.json().catch(() => null))?.error?.status;
    if ([409, 412].includes(created.status) || ['FAILED_PRECONDITION', 'ALREADY_EXISTS'].includes(code)) {
      return 'duplicate';
    }
    if (created.status !== 403) return 'unavailable';
    // A write on an existing document is evaluated as an update, which the rules refuse.
    const existing = await fetch(url, { headers });
    return existing.ok ? 'duplicate' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

// Each channel has its own document so a retry never overwrites the other channel.
// The Firestore precondition reserves the attempt across server instances.
export async function recordNotificationDelivery({
  requestUrl, headers, event, channel, version, retry, send,
}) {
  const url = `${requestUrl}/notificationDelivery/${event}_${channel}`;
  const entry = {
    event, channel, version, attemptId: randomUUID(), attemptedAt: new Date().toISOString(), status: 'sending',
  };
  const unavailable = async () => retry ? { error: storageUnavailable }
    : { status: await send(), journalError: true };
  let previous;
  try {
    const response = await fetch(url, { headers });
    if (!response.ok && response.status !== 404) return unavailable();
    previous = response.ok ? await response.json() : null;
  } catch {
    return unavailable();
  }
  const sameVersion = previous?.fields?.version?.stringValue === version;
  const previousStatus = previous?.fields?.status?.stringValue;
  if (retry && (!sameVersion || previousStatus !== 'failed'
    || previous.fields.attemptId?.stringValue !== retry.attemptId)) {
    return { error: 'retry_obsolete' };
  }
  if (sameVersion && previousStatus === 'sending') {
    // Let a later deliberate reminder proceed if a server stopped mid-send.
    const started = Date.parse(previous.fields.attemptedAt?.timestampValue);
    if (Date.now() - started < 120_000) return { error: 'delivery_in_progress' };
  }

  let reservation;
  try {
    const reserved = await writeEntry(url, headers, entry, previous?.updateTime);
    if (!reserved.ok) {
      const code = (await reserved.json().catch(() => null))?.error?.status;
      if ([409, 412].includes(reserved.status) || ['FAILED_PRECONDITION', 'ALREADY_EXISTS'].includes(code)) {
        return { error: 'retry_obsolete' };
      }
      // Older rules may still deny journal writes during deployment.
      if (reserved.status === 403) return unavailable();
      return { error: storageUnavailable };
    }
    reservation = (await reserved.json()).writeResults?.[0]?.updateTime;
    if (!reservation) return { error: storageUnavailable };
  } catch {
    return { error: storageUnavailable };
  }

  const status = await send();
  try {
    const response = await writeEntry(url, headers, { ...entry, status }, reservation);
    return { status, journalError: !response.ok };
  } catch {
    return { status, journalError: true };
  }
}
