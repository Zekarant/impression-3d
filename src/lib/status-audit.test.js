import { expect, it } from 'vitest';
import { applyLocalStatusChange, statusAuditEntry } from './status-audit';

it('journalise uniquement les vrais changements de statut', () => {
  const actor = { uid: 'uid-ada', email: 'ada@example.com', role: 'requester' };
  expect(statusAuditEntry({ status: 'quoted' }, { status: 'accepted' }, actor, 123)).toEqual({
    from: 'quoted', to: 'accepted', actorUid: actor.uid, actorEmail: actor.email,
    actorRole: 'requester', changedAt: 123,
  });
  expect(statusAuditEntry({ status: 'quoted' }, { estimate: { total: 4 } }, actor, 123)).toBeNull();
  expect(statusAuditEntry({ status: 'quoted' }, { status: 'quoted' }, actor, 123)).toBeNull();
});

it('conserve le journal local et affiche les changements dans l’ordre inverse', () => {
  const initial = { status: 'pending', id: 'r1' };
  const quoted = applyLocalStatusChange(initial, { status: 'quoted' }, 'a', 100);
  const accepted = applyLocalStatusChange(quoted, { status: 'accepted' }, 'b', 200);
  const updated = applyLocalStatusChange(accepted, { urgent: true }, 'c', 300);
  expect(updated.statusHistory).toEqual([
    { id: 'b', from: 'quoted', to: 'accepted', actorUid: null, actorEmail: null, actorRole: 'local-admin', changedAt: 200 },
    { id: 'a', from: 'pending', to: 'quoted', actorUid: null, actorEmail: null, actorRole: 'local-admin', changedAt: 100 },
  ]);
  expect(initial).not.toHaveProperty('statusHistory');
});
