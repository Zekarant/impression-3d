import { expect, it } from 'vitest';
import { retentionDecision } from './retention';

const now = Date.parse('2026-12-15T10:00:00Z');
const ago = days => now - days * 86_400_000;

it('sépare le nettoyage à 90 jours et la suppression du résumé au bout de 12 mois', () => {
  expect(retentionDecision({ status: 'picked_up', pickedUpAt: ago(90) }, null, now)).toEqual({ action: 'details', dueAt: now });
  const closed = Date.parse('2024-02-29T10:00:00Z');
  expect(retentionDecision({ status: 'picked_up', pickedUpAt: closed }, null, now)).toEqual({
    action: 'request', dueAt: Date.parse('2025-02-28T10:00:00Z'),
  });
});

it('utilise le dernier échange pour une demande refusée et signale les anciennes dates inconnues', () => {
  const audit = { to: 'rejected', changedAt: { toMillis: () => ago(120) } };
  expect(retentionDecision({ status: 'rejected', lastMessage: { sentAt: ago(20) } }, audit, now)).toEqual({
    action: 'request', dueAt: now + 70 * 86_400_000,
  });
  expect(retentionDecision({ status: 'rejected', createdAt: ago(1000) }, null, now)).toEqual({ action: 'unknown', dueAt: null });
});

it('propose seulement une vérification des demandes sans réponse et exclut une impression active', () => {
  expect(retentionDecision({ status: 'quoted', createdAt: ago(100), quotedAt: ago(90) }, null, now)).toEqual({ action: 'review', dueAt: now });
  expect(retentionDecision({ status: 'accepted', createdAt: ago(100) }, null, now)).toBeNull();
});
