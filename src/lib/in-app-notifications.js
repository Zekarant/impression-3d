const statusNotices = {
  quoted: { title: 'Devis à valider', dateField: 'quotedAt' },
  printing: { title: 'Impression en cours', dateField: 'printStartedAt' },
  completed: { title: 'Pièce prête à récupérer', dateField: 'completedAt' },
  rejected: { title: 'Demande refusée' },
  picked_up: { title: 'Pièce récupérée', dateField: 'pickedUpAt' },
};

function timestamp(value) {
  const ms = value?.toMillis?.() ?? value;
  return Number.isFinite(ms) && ms > 0 && ms <= 8.64e15 ? ms : null;
}

export function buildInAppNotifications(requests, uid, seen = new Set()) {
  if (!uid) return [];
  const entries = [];
  for (const request of requests) {
    if (request.ownerUid !== uid) continue;

    const add = (kind, version, title, date) => {
      const key = JSON.stringify([request.id, kind, version]);
      entries.push({
        key, kind, title, date, requestId: request.id, partName: request.partName || 'Ta pièce',
        read: seen.has(key),
        sortDate: date ?? timestamp(request.createdAt) ?? 0,
      });
    };

    const notice = Object.hasOwn(statusNotices, request.status) && statusNotices[request.status];
    if (notice) {
      const date = notice.dateField ? timestamp(request[notice.dateField]) : null;
      add(request.status, [request.lastStatusChangeId ?? null, date], notice.title, date);
    }

    const message = request.lastMessage;
    if (message?.role === 'owner' && message.id) {
      add('message', message.id, 'Nouveau message du propriétaire', timestamp(message.sentAt));
    }
  }
  return entries.sort((a, b) => Number(a.read) - Number(b.read) || b.sortDate - a.sortDate);
}

export function parseReadNotifications(value) {
  try {
    const keys = JSON.parse(value);
    return new Set(Array.isArray(keys) ? keys.filter(key => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}
