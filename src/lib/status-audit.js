import { batchCompletionPatch } from './batch-progress.js';

export function statusAuditEntry(current, next, actor, changedAt) {
  if (!next.status || next.status === current.status) return null;
  return {
    from: current.status ?? null,
    to: next.status,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    changedAt,
  };
}

export function applyLocalStatusChange(request, patch, id, changedAt) {
  const entry = statusAuditEntry(request, patch, { uid: null, email: null, role: 'local-admin' }, changedAt);
  return {
    ...request,
    ...patch,
    ...batchCompletionPatch(request, patch.status),
    ...(entry && { statusHistory: [{ id, ...entry }, ...(request.statusHistory ?? [])] }),
  };
}
