import { describe, expect, it } from 'vitest';
import { buildInAppNotifications, parseReadNotifications } from './in-app-notifications';

const request = {
  id: 'r1', ownerUid: 'ada', partName: 'Engrenage', status: 'quoted',
  quotedAt: 20, lastStatusChangeId: 'audit-1',
};

describe('notifications internes', () => {
  it('retrouve l’état à l’ouverture sans exposer les demandes d’un autre compte', () => {
    const requests = [
      request, { ...request, id: 'r2', ownerUid: 'bob', status: 'completed' },
      { ...request, id: 'r3', status: 'pending' },
    ];
    expect(buildInAppNotifications(requests, null)).toEqual([]);
    expect(buildInAppNotifications(requests, 'ada')).toMatchObject([
      { requestId: 'r1', kind: 'quoted', title: 'Devis à valider', date: 20, read: false },
    ]);
  });

  it('conserve la lecture après rechargement et distingue un devis révisé ou un nouveau statut', () => {
    const [initial] = buildInAppNotifications([request], 'ada');
    const seen = parseReadNotifications(JSON.stringify([initial.key]));
    expect(buildInAppNotifications([request], 'ada', seen)[0].read).toBe(true);
    expect(buildInAppNotifications([{ ...request, quotedAt: 30 }], 'ada', seen)[0].read).toBe(false);
    expect(buildInAppNotifications([{
      ...request, status: 'completed', completedAt: 40, lastStatusChangeId: 'audit-2',
    }], 'ada', seen)).toMatchObject([{ kind: 'completed', read: false }]);
  });

  it('remonte une précision du propriétaire sans inclure son contenu et ignore les réponses du demandeur', () => {
    const lastMessage = { id: 'm1', role: 'owner', sentAt: { toMillis: () => 30 }, body: 'privé' };
    const entries = buildInAppNotifications([{ ...request, lastMessage }], 'ada');
    expect(entries.map(entry => entry.kind)).toEqual(['message', 'quoted']);
    expect(entries[0]).toMatchObject({ date: 30, read: false });
    expect(JSON.stringify(entries)).not.toContain('privé');
    expect(buildInAppNotifications([{
      ...request, lastMessage: { ...lastMessage, role: 'requester' },
    }], 'ada')).toHaveLength(1);
  });

  it('accepte les anciennes demandes sans inventer de date et tolère les lectures locales invalides', () => {
    expect(buildInAppNotifications([{
      id: 'old', ownerUid: 'ada', createdAt: 100, status: 'rejected',
    }], 'ada', parseReadNotifications('{'))).toMatchObject([{ kind: 'rejected', date: null, read: false }]);
    expect([...parseReadNotifications('["valide",42,null]')]).toEqual(['valide']);
  });
});
