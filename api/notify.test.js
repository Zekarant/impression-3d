import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import handler from './notify.js';

const WEBHOOK = 'https://discord.com/api/webhooks/1/secret';

// Valeurs au format REST de Firestore.
const str = (stringValue) => ({ stringValue });
const int = (n) => ({ integerValue: String(n) });
const firestoreDoc = (over = {}) => ({
  fields: {
    id: str('req_1'),
    firstName: str('Ada'), lastName: str('Lovelace'), partName: str('Engrenage'),
    description: str(''), status: str('pending'), ownerUid: str('uid_ada'),
    quantity: int(1), createdAt: int(Date.now()),
    colorType: str('mono'), color: { mapValue: { fields: { name: str('Noir') } } },
    ...over,
  },
});

const mockRes = () => {
  const res = { statusCode: null, body: null };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
};
const mockReq = (over = {}) => ({
  method: 'POST',
  headers: { authorization: 'Bearer good-token' },
  body: { requestId: 'req_1' },
  ...over,
});

// Route chaque appel fetch selon l'URL appelée.
const setupFetch = ({ lookup, doc, hook } = {}) => {
  const calls = [];
  const fn = vi.fn(async (url, init) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    if (u.includes('identitytoolkit')) {
      return lookup ?? { ok: true, json: async () => ({ users: [{ localId: 'uid_ada' }] }) };
    }
    if (u.includes('firestore.googleapis.com')) {
      return doc ?? { ok: true, status: 200, json: async () => firestoreDoc() };
    }
    if (u === WEBHOOK) return hook ?? { ok: true, status: 204 };
    throw new Error(`fetch inattendu: ${u}`);
  });
  vi.stubGlobal('fetch', fn);
  return calls;
};

const ENV = { WEBHOOK_URL: WEBHOOK, VITE_FIREBASE_API_KEY: 'key', VITE_FIREBASE_PROJECT_ID: 'proj' };
const saved = {};

beforeEach(() => {
  for (const k of Object.keys(ENV)) { saved[k] = process.env[k]; process.env[k] = ENV[k]; }
});
afterEach(() => {
  for (const k of Object.keys(ENV)) {
    if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

const run = async (req = mockReq()) => { const res = mockRes(); await handler(req, res); return res; };

describe('api/notify', () => {
  it('envoie la notification pour une demande valide de l\'appelant', async () => {
    const calls = setupFetch();
    const res = await run();
    expect(res.statusCode).toBe(200);
    const hook = calls.find((c) => c.url === WEBHOOK);
    expect(hook).toBeTruthy();
    expect(JSON.parse(hook.init.body).embeds[0].title).toContain('Engrenage');
  });

  it('le contenu vient de Firestore, jamais du corps de la requête', async () => {
    const calls = setupFetch();
    await run(mockReq({ body: { requestId: 'req_1', partName: 'SPAM', content: 'SPAM' } }));
    const sent = calls.find((c) => c.url === WEBHOOK).init.body;
    expect(sent).not.toContain('SPAM');
  });

  it('refuse autre chose que POST', async () => {
    setupFetch();
    expect((await run(mockReq({ method: 'GET' }))).statusCode).toBe(405);
  });

  it('503 si WEBHOOK_URL n\'est pas configurée (et rien n\'est appelé)', async () => {
    delete process.env.WEBHOOK_URL;
    const calls = setupFetch();
    expect((await run()).statusCode).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it('400 sans jeton ou avec un id de demande invalide', async () => {
    setupFetch();
    expect((await run(mockReq({ headers: {} }))).statusCode).toBe(400);
    expect((await run(mockReq({ body: { requestId: '../config/private' } }))).statusCode).toBe(400);
    expect((await run(mockReq({ body: {} }))).statusCode).toBe(400);
  });

  it('401 si le jeton Firebase est invalide', async () => {
    const calls = setupFetch({ lookup: { ok: false, json: async () => ({}) } });
    expect((await run()).statusCode).toBe(401);
    expect(calls.some((c) => c.url === WEBHOOK)).toBe(false);
  });

  it('403 si la demande appartient à quelqu\'un d\'autre', async () => {
    const calls = setupFetch({ doc: { ok: true, status: 200, json: async () => firestoreDoc({ ownerUid: str('uid_autre') }) } });
    expect((await run()).statusCode).toBe(403);
    expect(calls.some((c) => c.url === WEBHOOK)).toBe(false);
  });

  it('409 si la demande n\'est plus en attente', async () => {
    setupFetch({ doc: { ok: true, status: 200, json: async () => firestoreDoc({ status: str('accepted') }) } });
    expect((await run()).statusCode).toBe(409);
  });

  it('409 si la demande est trop ancienne (anti-rejeu)', async () => {
    const old = Date.now() - 60 * 60 * 1000;
    setupFetch({ doc: { ok: true, status: 200, json: async () => firestoreDoc({ createdAt: int(old) }) } });
    const res = await run();
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('too_old');
  });

  it('404 si la demande n\'existe pas', async () => {
    setupFetch({ doc: { ok: false, status: 404, json: async () => ({}) } });
    expect((await run()).statusCode).toBe(404);
  });

  it('502 si le webhook répond en erreur ou est injoignable', async () => {
    setupFetch({ hook: { ok: false, status: 500 } });
    expect((await run()).statusCode).toBe(502);

    setupFetch();
    const failing = vi.fn(async (url) => {
      if (String(url) === WEBHOOK) throw new Error('réseau');
      return String(url).includes('identitytoolkit')
        ? { ok: true, json: async () => ({ users: [{ localId: 'uid_ada' }] }) }
        : { ok: true, status: 200, json: async () => firestoreDoc() };
    });
    vi.stubGlobal('fetch', failing);
    expect((await run()).statusCode).toBe(502);
  });

  it('ne fuit pas l\'URL du webhook dans les réponses', async () => {
    setupFetch({ hook: { ok: false, status: 500 } });
    const res = await run();
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});