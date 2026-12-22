import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import handler from './notify.js';

// Gmail est simulé : on capture le message au lieu de l'envoyer.
const sendMail = vi.hoisted(() => vi.fn(async () => ({})));
const createTransport = vi.hoisted(() => vi.fn());
vi.mock('nodemailer', () => ({
  default: { createTransport: (options) => { createTransport(options); return { sendMail }; } },
}));
const sendNotification = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('web-push', () => ({ sendNotification }));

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
const setupFetch = ({ lookup, doc, hook, devices, feedback, journal = new Map(), journalDenied = false } = {}) => {
  const calls = [];
  const fn = vi.fn(async (url, init) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    if (u.includes('identitytoolkit')) {
      return lookup ?? { ok: true, json: async () => ({ users: [{ localId: 'uid_ada' }] }) };
    }
    if (u.includes('/pushSubscriptions/')) {
      if (init?.method === 'DELETE') return { ok: true };
      return { ok: true, json: async () => ({ documents: devices ?? [] }) };
    }
    if (u.includes('/feedback/print')) {
      return feedback ?? { ok: false, status: 404, json: async () => ({}) };
    }
    if (u.endsWith('/documents:commit')) {
      if (journalDenied) return { ok: false, status: 403 };
      const { update, currentDocument } = JSON.parse(init.body).writes[0];
      const key = update.name.split('/').pop();
      const previous = journal.get(key);
      if (previous ? previous.updateTime !== currentDocument.updateTime : currentDocument.exists !== false) {
        return { ok: false, status: 400, json: async () => ({ error: { status: 'FAILED_PRECONDITION' } }) };
      }
      const next = { fields: update.fields, updateTime: String(Number(previous?.updateTime ?? 0) + 1) };
      journal.set(key, next);
      return { ok: true, json: async () => ({ writeResults: [{ updateTime: next.updateTime }] }) };
    }
    if (u.includes('/notificationDelivery/')) {
      if (journalDenied) return { ok: false, status: 403 };
      const previous = journal.get(u.split('/').pop());
      return previous ? { ok: true, json: async () => previous } : { ok: false, status: 404 };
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

const APP_URL = 'https://impression.example.org';
const ADMIN_URL = `${APP_URL}/#admin/demandes`;
const ENV = {
  WEBHOOK_URL: WEBHOOK, VITE_FIREBASE_API_KEY: 'key', VITE_FIREBASE_PROJECT_ID: 'proj', APP_URL,
  GMAIL_NOTIFICATIONS_ENABLED: '',
};
const saved = {};

beforeEach(() => {
  for (const k of Object.keys(ENV)) { saved[k] = process.env[k]; process.env[k] = ENV[k]; }
});

describe('api/notify · push au demandeur', () => {
  const ownerLookup = { ok: true, json: async () => ({
    users: [{ localId: 'owner', email: 'owner@example.org', emailVerified: true }],
  }) };
  const deviceId = 'a'.repeat(64);
  const device = (endpoint) => ({
    name: `projects/proj/databases/(default)/documents/pushSubscriptions/uid_ada/devices/${deviceId}`,
    fields: { endpoint: str(endpoint), p256dh: str('public-device-key'), auth: str('device-auth') },
  });
  const endpoint = 'https://fcm.googleapis.com/fcm/send/subscription';

  beforeEach(() => {
    vi.stubEnv('VITE_ADMIN_EMAILS', 'owner@example.org');
    vi.stubEnv('GMAIL_USER', '');
    vi.stubEnv('GMAIL_APP_PASSWORD', '');
    vi.stubEnv('WEB_PUSH_SUBJECT', 'mailto:owner@example.org');
    vi.stubEnv('VITE_WEB_PUSH_PUBLIC_KEY', 'vapid-pub');
    vi.stubEnv('WEB_PUSH_PRIVATE_KEY', 'vapid-private');
    sendNotification.mockReset();
    sendNotification.mockResolvedValue({});
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['quote_sent', 'quoted'], ['ready', 'completed'], ['printing', 'printing'],
    ['rejected', 'rejected'], ['picked_up', 'picked_up'],
  ])('envoie %s à l’appareil du demandeur même sans Gmail', async (event, status) => {
    const calls = setupFetch({ lookup: ownerLookup, doc: docWith({ status: str(status) }), devices: [device(endpoint)] });
    const res = await run(mockReq({ body: { ...body(event, 'req_1'), ownerUid: 'bob', text: 'texte fourni par le client' } }));
    expect(res.statusCode).toBe(200);
    expect(res.body.delivery).toEqual({ email: 'none', push: 'sent' });
    expect(calls.find(call => call.url.includes('/pushSubscriptions/')).url).toContain('/uid_ada/devices');
    expect(sendNotification).toHaveBeenCalledExactlyOnceWith(
      { endpoint, keys: { p256dh: 'public-device-key', auth: 'device-auth' } },
      JSON.stringify({ event, requestId: 'req_1' }),
      expect.objectContaining({ vapidDetails: expect.objectContaining({ publicKey: 'vapid-pub' }) }),
    );
  });

  it('refuse les déclenchements non autorisés et ignore les adresses hors des fournisseurs push', async () => {
    setupFetch({ doc: docWith({ status: str('quoted') }), devices: [device(endpoint)] });
    expect((await run(mockReq({ body: body('quote_sent', 'req_1') }))).statusCode).toBe(403);
    setupFetch({ lookup: ownerLookup, doc: docWith({ status: str('accepted') }), devices: [device(endpoint)] });
    expect((await run(mockReq({ body: body('ready', 'req_1') }))).statusCode).toBe(409);
    setupFetch({ lookup: ownerLookup, doc: docWith({ status: str('completed') }), devices: [device('https://example.org/push')] });
    const res = await run(mockReq({ body: body('ready', 'req_1') }));
    expect(res.statusCode).toBe(200);
    expect(res.body.delivery).toEqual({ email: 'none', push: 'none' });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it('retire un appareil désabonné chez le fournisseur', async () => {
    const calls = setupFetch({ lookup: ownerLookup, doc: docWith({ status: str('completed') }), devices: [device(endpoint)] });
    sendNotification.mockRejectedValue({ statusCode: 410 });
    const res = await run(mockReq({ body: body('ready', 'req_1') }));
    expect(res.statusCode).toBe(200);
    expect(calls.find(call => call.init?.method === 'DELETE')?.url).toContain(`/uid_ada/devices/${deviceId}`);
  });

  it('conserve les résultats par canal et ne rejoue que le push en échec, une seule fois', async () => {
    vi.stubEnv('GMAIL_NOTIFICATIONS_ENABLED', 'true');
    vi.stubEnv('GMAIL_USER', 'owner@example.org');
    vi.stubEnv('GMAIL_APP_PASSWORD', 'test');
    sendMail.mockClear().mockResolvedValue({});
    sendNotification.mockRejectedValueOnce(new Error('push refusé'));
    const journal = new Map();
    setupFetch({ lookup: ownerLookup, journal, devices: [device(endpoint)], doc: docWith({
      status: str('completed'), ownerEmail: str('ada@example.org'), lastStatusChangeId: str('audit-1'),
    }) });
    const original = body('ready', 'req_1');
    const first = await run(mockReq({ body: original }));
    expect(first.body.delivery).toEqual({ email: 'sent', push: 'failed' });
    const entry = journal.get('ready_push').fields;
    expect(entry.status.stringValue).toBe('failed');
    expect(journal.get('ready_email').fields.status.stringValue).toBe('sent');
    expect(Object.keys(entry).sort()).toEqual(['attemptId', 'attemptedAt', 'channel', 'event', 'status', 'version']);
    const retry = mockReq({ body: { ...original, retry: { channel: 'push', attemptId: entry.attemptId.stringValue } } });
    const responses = await Promise.all([run(retry), run(retry)]);
    expect(responses.map(res => res.statusCode).sort()).toEqual([200, 409]);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendNotification).toHaveBeenCalledTimes(2);
    expect(journal.get('ready_push').fields.status.stringValue).toBe('sent');
  });

  it('n’envoie aucun e-mail par défaut, même si les anciens secrets sont renseignés', async () => {
    vi.stubEnv('GMAIL_USER', 'owner@example.org');
    vi.stubEnv('GMAIL_APP_PASSWORD', 'secret-de-test');
    sendMail.mockClear();
    const journal = new Map();
    setupFetch({ lookup: ownerLookup, journal, devices: [device(endpoint)], doc: docWith({
      status: str('quoted'), ownerEmail: str('ada@example.org'),
    }) });

    const response = await run(mockReq({ body: body('quote_sent', 'quote_push_only') }));

    expect(response.statusCode).toBe(200);
    expect(response.body.delivery).toEqual({ email: 'none', push: 'sent' });
    expect(journal.get('quote_sent_email').fields.status.stringValue).toBe('unconfigured');
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('poursuit l’envoi normal si les règles du journal sont absentes et refuse la relance ciblée', async () => {
    setupFetch({ lookup: ownerLookup, journalDenied: true, devices: [device(endpoint)], doc: docWith({ status: str('completed') }) });
    const original = body('ready', 'req_1');
    expect((await run(mockReq({ body: original }))).body).toMatchObject({ ok: true, journalError: true });
    const retry = { channel: 'push', attemptId: 'a'.repeat(36) };
    expect((await run(mockReq({ body: { ...original, retry } }))).body.error).toBe('journal_unavailable');
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });
});
afterEach(() => {
  for (const k of Object.keys(ENV)) {
    if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  }
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const run = async (req = mockReq()) => { const res = mockRes(); await handler(req, res); return res; };

describe('api/notify', () => {
  it('envoie la notification pour une demande valide de l\'appelant', async () => {
    const calls = setupFetch();
    const res = await run();
    expect(res.statusCode).toBe(200);
    expect(calls.find(c => c.url.includes('firestore.googleapis.com')).init.headers.Authorization)
      .toBe('Bearer good-token');
    const hook = calls.find((c) => c.url === WEBHOOK);
    expect(hook).toBeTruthy();
    expect(JSON.parse(hook.init.body)).toEqual({ content: `Nouvelle demande d’impression\n${ADMIN_URL}` });
  });

  it('une seule alerte « nouvelle demande », même sur une autre instance serveur', async () => {
    const journal = new Map();
    const calls = setupFetch({ journal });
    expect((await run()).statusCode).toBe(200);
    const again = await run();
    expect(again.statusCode).toBe(409);
    expect(again.body.error).toBe('already_sent');
    expect(calls.filter(c => c.url === WEBHOOK)).toHaveLength(1);
    const reservation = calls.find(c => c.url.endsWith('/documents:commit'));
    expect(reservation.init.headers.Authorization).toBe('Bearer good-token');
    expect(JSON.parse(reservation.init.body).writes[0]).toMatchObject({
      update: { name: 'projects/proj/databases/(default)/documents/requests/req_1/ownerAlerts/new',
        fields: { event: { stringValue: 'new' } } },
      currentDocument: { exists: false },
    });
  });

  it('transmet le jeton App Check du navigateur à Firestore, et rien d’autre', async () => {
    let calls = setupFetch();
    await run(mockReq({ headers: { authorization: 'Bearer good-token', 'x-firebase-appcheck': 'app.check-token_1' } }));
    const firestoreCalls = calls.filter(c => c.url.includes('firestore.googleapis.com'));
    expect(firestoreCalls.length).toBeGreaterThan(0);
    for (const call of firestoreCalls) expect(call.init.headers['X-Firebase-AppCheck']).toBe('app.check-token_1');

    calls = setupFetch();
    await run(mockReq({ headers: { authorization: 'Bearer good-token', 'x-firebase-appcheck': 'bad\r\nheader' } }));
    expect(calls.find(c => c.url.includes('firestore.googleapis.com')).init.headers).not.toHaveProperty('X-Firebase-AppCheck');
  });

  it('reconnaît une alerte déjà réservée quand Firestore refuse la réécriture', async () => {
    const calls = setupFetch();
    const fetchMock = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      if (String(url).endsWith('/documents:commit')) return { ok: false, status: 403, json: async () => ({}) };
      if (String(url).endsWith('/ownerAlerts/new')) return { ok: true, json: async () => ({}) };
      return fetchMock(url, init);
    }));
    expect((await run()).statusCode).toBe(409);
    expect(calls.some(c => c.url === WEBHOOK)).toBe(false);
  });

  it('se replie sur la mémoire de l’instance si les règles refusent la réservation', async () => {
    const calls = setupFetch({ journalDenied: true });
    const fetchMock = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url, init) => (String(url).includes('/ownerAlerts/')
      ? { ok: false, status: 403 } : fetchMock(url, init))));
    expect((await run(mockReq({ body: { requestId: 'req_fallback' } }))).statusCode).toBe(200);
    expect((await run(mockReq({ body: { requestId: 'req_fallback' } }))).statusCode).toBe(409);
    expect(calls.filter(c => c.url === WEBHOOK)).toHaveLength(1);
  });

  it('ne transmet rien si Firestore refuse la lecture privée', async () => {
    const calls = setupFetch({ doc: { ok: false, status: 403 } });
    expect((await run()).statusCode).toBe(403);
    expect(calls.some(c => c.url === WEBHOOK)).toBe(false);
  });

  it('utilise le domaine Vercel configuré et exclut le contenu privé et les données de la requête', async () => {
    delete process.env.APP_URL;
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'impression.vercel.app');
    const calls = setupFetch({ doc: docWith({
      description: str('Description privée'), link: str('https://exemple.fr/modele-prive'),
      file: { mapValue: { fields: { name: str('piece-privee.stl') } } },
    }) });
    const res = await run(mockReq({
      headers: { authorization: 'Bearer good-token', 'x-forwarded-host': 'autre.example.org' },
      body: { requestId: 'req_1', partName: 'SPAM', content: 'SPAM' },
    }));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(calls.find(c => c.url === WEBHOOK).init.body)).toEqual({
      content: 'Nouvelle demande d’impression\nhttps://impression.vercel.app/#admin/demandes',
    });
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

  it('refuse un événement inconnu', async () => {
    setupFetch();
    expect((await run(mockReq({ body: { requestId: 'req_1', event: 'hack' } }))).statusCode).toBe(400);
  });
});

const quoteEstimate = { mapValue: { fields: { total: { doubleValue: 5.63 }, grams: int(45), hours: int(3), source: str('quote') } } };
const docWith = (over) => ({ ok: true, status: 200, json: async () => firestoreDoc({ estimate: quoteEstimate, ...over }) });
const body = (event, id) => ({ requestId: id, event });

describe('api/notify · quote_answered (alerte propriétaire)', () => {
  it('envoie une alerte quand le demandeur accepte', async () => {
    const calls = setupFetch({ doc: docWith({ status: str('accepted') }) });
    const res = await run(mockReq({ body: body('quote_answered', 'qa_1') }));
    expect(res.statusCode).toBe(200);
    const sent = JSON.parse(calls.find((c) => c.url === WEBHOOK).init.body);
    expect(sent).toEqual({ content: `Nouvelle réponse à un devis\n${ADMIN_URL}` });
  });

  it('envoie une alerte quand il refuse', async () => {
    const calls = setupFetch({ doc: docWith({ status: str('cancelled') }) });
    await run(mockReq({ body: body('quote_answered', 'qa_2') }));
    expect(JSON.parse(calls.find(c => c.url === WEBHOOK).init.body)).toEqual({
      content: `Nouvelle réponse à un devis\n${ADMIN_URL}`,
    });
  });

  it('une seule alerte par réponse (anti-rejeu)', async () => {
    setupFetch({ doc: docWith({ status: str('accepted') }) });
    expect((await run(mockReq({ body: body('quote_answered', 'qa_3') }))).statusCode).toBe(200);
    expect((await run(mockReq({ body: body('quote_answered', 'qa_3') }))).statusCode).toBe(409);
  });

  it('alerte à nouveau si une demande modifiée a reçu un nouveau devis', async () => {
    const request = mockReq({ body: body('quote_answered', 'qa_updated') });
    setupFetch({ doc: docWith({ status: str('accepted'), quotedAt: int(100) }) });
    expect((await run(request)).statusCode).toBe(200);
    setupFetch({ doc: docWith({ status: str('accepted'), quotedAt: int(200) }) });
    expect((await run(request)).statusCode).toBe(200);
  });

  it('409 sans devis ou sans réponse ; 403 pour la demande d\'un autre', async () => {
    setupFetch({ doc: docWith({ status: str('quoted') }) });
    expect((await run(mockReq({ body: body('quote_answered', 'qa_4') }))).statusCode).toBe(409);
    setupFetch({ doc: { ok: true, status: 200, json: async () => firestoreDoc({ status: str('accepted') }) } });
    expect((await run(mockReq({ body: body('quote_answered', 'qa_5') }))).statusCode).toBe(409);
    setupFetch({ doc: docWith({ status: str('accepted'), ownerUid: str('uid_autre') }) });
    expect((await run(mockReq({ body: body('quote_answered', 'qa_6') }))).statusCode).toBe(403);
  });
});

describe('api/notify · feedback (alerte propriétaire)', () => {
  const pickedUp = (over = {}) => docWith({ status: str('picked_up'), ...over });
  const feedbackDoc = (over = {}) => ({ ok: true, status: 200, json: async () => ({ fields: {
    rating: int(4), comment: str('Très propre, merci'), shareConsent: { booleanValue: false },
    updatedAt: { timestampValue: new Date().toISOString() }, ...over,
  } }) });
  const send = id => run(mockReq({ body: { ...body('feedback', id), comment: 'SPAM' } }));

  it('alerte le propriétaire sans transmettre la note ni le commentaire privé', async () => {
    const calls = setupFetch({ doc: pickedUp(), feedback: feedbackDoc() });
    expect((await send('fb_1')).statusCode).toBe(200);
    expect(calls.find(c => c.url.includes('/feedback/print')).init.headers.Authorization).toBe('Bearer good-token');
    const sent = JSON.parse(calls.find(c => c.url === WEBHOOK).init.body);
    expect(sent).toEqual({ content: `Nouveau retour sur une impression\n${ADMIN_URL}` });
  });

  it('une seule alerte par version du retour', async () => {
    const updatedAt = { timestampValue: new Date().toISOString() };
    const journal = new Map();
    setupFetch({ doc: pickedUp(), feedback: feedbackDoc({ updatedAt }), journal });
    expect((await send('fb_2')).statusCode).toBe(200);
    setupFetch({ doc: pickedUp(), feedback: feedbackDoc({ updatedAt }), journal });
    expect((await send('fb_2')).statusCode).toBe(409);
    expect([...journal.keys()]).toEqual([`feedback-${Date.parse(updatedAt.timestampValue)}`]);
  });

  it('refuse un autre demandeur, une demande non retirée, un retour absent ou ancien', async () => {
    setupFetch({ doc: pickedUp({ ownerUid: str('uid_autre') }), feedback: feedbackDoc() });
    expect((await send('fb_3')).statusCode).toBe(403);
    setupFetch({ doc: docWith({ status: str('completed') }), feedback: feedbackDoc() });
    expect((await send('fb_4')).statusCode).toBe(409);
    setupFetch({ doc: pickedUp() });
    expect((await send('fb_5')).statusCode).toBe(404);
    const calls = setupFetch({ doc: pickedUp(), feedback: feedbackDoc({ updatedAt: { timestampValue: new Date(Date.now() - 3_600_000).toISOString() } }) });
    expect((await send('fb_6')).statusCode).toBe(409);
    expect(calls.some(c => c.url === WEBHOOK)).toBe(false);
  });
});

describe('api/notify · quote_sent (e-mail au demandeur)', () => {
  const MAIL_ENV = { GMAIL_NOTIFICATIONS_ENABLED: 'true', GMAIL_USER: 'boss@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh', GMAIL_APP_PASWWORD: '', VITE_ADMIN_EMAILS: 'boss@exemple.fr', APP_URL: 'https://app.exemple.fr' };
  const adminLookup = { ok: true, json: async () => ({ users: [{ localId: 'uid_boss', email: 'Boss@exemple.fr', emailVerified: true }] }) };
  const quoted = (over = {}) => docWith({ status: str('quoted'), ownerEmail: str('ada@exemple.fr'), ...over });
  const saved2 = {};
  beforeEach(() => {
    sendMail.mockReset(); sendMail.mockResolvedValue({});
    for (const k of Object.keys(MAIL_ENV)) { saved2[k] = process.env[k]; process.env[k] = MAIL_ENV[k]; }
  });
  afterEach(() => { for (const k of Object.keys(MAIL_ENV)) { if (saved2[k] === undefined) delete process.env[k]; else process.env[k] = saved2[k]; } });
  const go = () => run(mockReq({ body: body('quote_sent', 'qs_1') }));

  it('utilise le secret de production existant quand le nom standard est absent', async () => {
    delete process.env.GMAIL_APP_PASSWORD;
    process.env.GMAIL_APP_PASWWORD = 'secret-de-test';
    setupFetch({ lookup: adminLookup, doc: quoted() });
    const res = await go();
    expect(res.statusCode).toBe(200);
    expect(res.body.delivery.email).toBe('sent');
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenLastCalledWith(expect.objectContaining({
      auth: { user: MAIL_ENV.GMAIL_USER, pass: 'secret-de-test' },
    }));
  });

  it('ignore l’en-tête Host de la requête pour les liens de l’e-mail', async () => {
    delete process.env.APP_URL;
    setupFetch({ lookup: adminLookup, doc: quoted() });
    const res = await run(mockReq({
      headers: { authorization: 'Bearer good-token', 'x-forwarded-host': 'pirate.example.org' },
      body: body('quote_sent', 'qs_1'),
    }));
    expect(res.statusCode).toBe(200);
    expect(sendMail.mock.calls[0][0].html).not.toContain('pirate.example.org');
  });

  it('le propriétaire envoie l\'e-mail au demandeur, contenu issu de Firestore', async () => {
    setupFetch({ lookup: adminLookup, doc: quoted({ partName: str('<b>Pièce</b>') }) });
    const res = await go();
    expect(res.statusCode).toBe(200);
    expect(res.body.delivery).toEqual({ email: 'sent', push: 'none' });
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe('ada@exemple.fr');
    expect(mail.from).toContain('boss@gmail.com');
    expect(mail.subject).toContain('5,63 €');
    expect(mail.html).toContain('href="https://app.exemple.fr/#mes-demandes"');
    expect(mail.html).not.toContain('<b>Pièce</b>'); // échappé
  });

  it('403 pour un non-propriétaire ou un e-mail non vérifié', async () => {
    setupFetch({ doc: quoted() }); // uid_ada, sans e-mail
    expect((await go()).statusCode).toBe(403);
    setupFetch({ lookup: { ok: true, json: async () => ({ users: [{ localId: 'x', email: 'boss@exemple.fr', emailVerified: false }] }) }, doc: quoted() });
    expect((await go()).statusCode).toBe(403);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('409 si la demande n\'est pas « quoted » ou n\'a pas d\'e-mail', async () => {
    setupFetch({ lookup: adminLookup, doc: quoted({ status: str('accepted') }) });
    expect((await go()).statusCode).toBe(409);
    setupFetch({ lookup: adminLookup, doc: quoted({ ownerEmail: { nullValue: null } }) });
    expect((await go()).statusCode).toBe(409);
  });

  it('503 si Gmail n\'est pas configuré, 502 si l\'envoi échoue (sans fuite du mot de passe)', async () => {
    delete process.env.GMAIL_APP_PASSWORD;
    setupFetch({ lookup: adminLookup, doc: quoted() });
    expect((await go()).statusCode).toBe(503);
    process.env.GMAIL_APP_PASSWORD = 'abcd efgh';
    sendMail.mockRejectedValue(new Error('Invalid login abcd efgh'));
    setupFetch({ lookup: adminLookup, doc: quoted() });
    const res = await go();
    expect(res.statusCode).toBe(502);
    expect(res.body.delivery).toEqual({ email: 'failed', push: 'none' });
    expect(JSON.stringify(res.body)).not.toContain('abcd');
  });

  it('ready : e-mail « à récupérer » avec le montant restant dû, seulement si « completed »', async () => {
    setupFetch({ lookup: adminLookup, doc: quoted({ status: str('completed') }) });
    const res = await run(mockReq({ body: body('ready', 'rd_1') }));
    expect(res.statusCode).toBe(200);
    const mail = sendMail.mock.calls[0][0];
    expect(mail.subject).toContain('prête');
    expect(mail.text).toContain('5,63 €');

    sendMail.mockClear();
    setupFetch({ lookup: adminLookup, doc: quoted({ status: str('completed'), paid: { booleanValue: true } }) });
    await run(mockReq({ body: body('ready', 'rd_2') }));
    expect(sendMail.mock.calls[0][0].text).not.toContain('à régler');
  });

  it.each([
    ['printing', 'printing', 'a commencé', '3,0 h'],
    ['rejected', 'rejected', 'pas pu être acceptée', 'Fichier illisible'],
    ['picked_up', 'picked_up', 'Qu’as-tu pensé', 'Mes demandes'],
  ])('%s : e-mail au demandeur, seulement dans le bon statut', async (event, status, subject, text) => {
    setupFetch({ lookup: adminLookup, doc: quoted({ status: str(status), ownerNotes: str('Fichier illisible') }) });
    expect((await run(mockReq({ body: body(event, `${event}_1`) }))).statusCode).toBe(200);
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe('ada@exemple.fr');
    expect(mail.subject).toContain(subject);
    expect(mail.text).toContain(text);

    sendMail.mockClear();
    setupFetch({ lookup: adminLookup, doc: quoted({ status: str('accepted') }) });
    expect((await run(mockReq({ body: body(event, `${event}_2`) }))).statusCode).toBe(409);
    setupFetch({ doc: quoted({ status: str(status) }) });
    expect((await run(mockReq({ body: body(event, `${event}_3`) }))).statusCode).toBe(403);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('ready : refusé hors « completed » et à un non-propriétaire', async () => {
    setupFetch({ lookup: adminLookup, doc: quoted({ status: str('accepted') }) });
    expect((await run(mockReq({ body: body('ready', 'rd_3') }))).statusCode).toBe(409);
    setupFetch({ doc: quoted({ status: str('completed') }) });
    expect((await run(mockReq({ body: body('ready', 'rd_4') }))).statusCode).toBe(403);
    expect(sendMail).not.toHaveBeenCalled();
  });
});
