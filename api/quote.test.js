import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from './quote.js';

const mocks = vi.hoisted(() => {
  const request = { collection: () => ({ doc: () => ({ id: 'audit-1' }) }) };
  const transaction = { getAll: vi.fn(), update: vi.fn(), set: vi.fn() };
  const db = { doc: vi.fn(path => path === 'requests/r1' ? request : path), runTransaction: vi.fn(callback => callback(transaction)) };
  return { request, transaction, db, verifyIdToken: vi.fn(), verifyAppCheck: vi.fn() };
});
vi.mock('firebase-admin/app-check', () => ({ getAppCheck: () => ({ verifyToken: mocks.verifyAppCheck }) }));
vi.mock('firebase-admin/app', () => ({ cert: vi.fn(), getApps: () => [{ name: 'official-quotes' }], initializeApp: vi.fn() }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ verifyIdToken: mocks.verifyIdToken }) }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'server-time' }, getFirestore: () => mocks.db }));

const snapshot = data => ({ exists: true, data: () => data });
const body = {
  requestId: 'r1', expected: { status: 'pending', editVersion: 0, quotedAt: null },
  draft: { grams: 100, hours: 1, previewTotal: 2.8, override: null,
    pickupBy: '2026-12-20', rightsStatus: 'original', filaments: [] },
};
async function submit(input = body) {
  const res = {
    setHeader: vi.fn(), status: vi.fn(function () { return this; }), json: vi.fn(),
  };
  await handler({ method: 'POST', headers: { authorization: 'Bearer session' }, body: input }, res);
  return res;
}

describe('route de devis', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-16T12:00:00Z'));
    vi.stubEnv('VITE_ADMIN_EMAILS', 'owner@example.test');
    mocks.verifyIdToken.mockResolvedValue({ uid: 'owner', email_verified: true, email: 'owner@example.test' });
    mocks.transaction.getAll.mockResolvedValue([
      snapshot({ status: 'pending', quantity: 2, order: 10, material: 'pla', estimate: { total: 1, source: 'volume' } }),
      snapshot({ pricing: { filamentPricesByMaterial: { pla: 13 } } }),
    ]);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  it('contrôle le rôle avant toute opération Firestore', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'other', email_verified: true, email: 'other@example.test' });
    expect((await submit()).status).toHaveBeenCalledWith(403);
    expect(mocks.db.runTransaction).not.toHaveBeenCalled();
  });

  it('exige un jeton App Check valide quand App Check est imposé', async () => {
    vi.stubEnv('APPCHECK_ENFORCED', 'true');
    mocks.verifyAppCheck.mockRejectedValue(new Error('invalid'));
    const res = await submit();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: 'app-check-failed' });
    expect(mocks.db.runTransaction).not.toHaveBeenCalled();

    mocks.verifyAppCheck.mockResolvedValue({ appId: 'app' });
    expect((await submit()).json).toHaveBeenCalledWith({ status: 'quoted', total: 2.8 });
  });

  it('enregistre dans la même transaction le devis, l’audit et le résumé public', async () => {
    const res = await submit({ ...body, draft: { ...body.draft, total: 0, quantity: 99, order: 'fourni par le client' } });
    expect(res.json).toHaveBeenCalledWith({ status: 'quoted', total: 2.8 });
    expect(mocks.transaction.update).toHaveBeenCalledWith(mocks.request, expect.objectContaining({
      quote: expect.objectContaining({ total: 2.8, order: expect.objectContaining({ pickupBy: body.draft.pickupBy }) }),
      lastStatusChangeId: 'audit-1',
    }));
    expect(mocks.transaction.set).toHaveBeenCalledWith({ id: 'audit-1' }, expect.objectContaining({
      from: 'pending', to: 'quoted', actorUid: 'owner', changedAt: 'server-time',
    }));
    expect(mocks.transaction.set).toHaveBeenCalledWith('publicQueue/r1', {
      status: 'quoted', order: 10, durationHours: null, printStartedAt: null,
    });
  });

  it('ne persiste rien si les tarifs changent après l’affichage du prix', async () => {
    const res = await submit({ ...body, draft: { ...body.draft, previewTotal: 1 } });
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({ error: 'quote-price-changed' });
    expect(mocks.transaction.update).not.toHaveBeenCalled();
    expect(mocks.transaction.set).not.toHaveBeenCalled();
  });
});
