import { Buffer } from 'node:buffer';
import { once } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMoonrakerBridge } from './moonraker-bridge.js';

const origin = 'https://impression-3d.vercel.app';
const printerUrl = 'http://printer.local:4408';
let server;

async function bridge(options) {
  server = createMoonrakerBridge({ printerUrl, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

afterEach(async () => {
  if (!server) return;
  const listener = once(server, 'close');
  server.close();
  await listener;
  server = null;
});

describe('relais Moonraker local', () => {
  it('lit le statut via une route fixe et réduit la réponse aux données du suivi', async () => {
    const fetchPrinter = vi.fn().mockResolvedValue(Response.json({
      result: { status: {
        print_stats: { state: 'printing', filename: 'models/cale.gcode', message: 'donnée interne' },
        virtual_sdcard: { progress: 0.51 },
      } },
    }));
    const base = await bridge({ apiKey: 'key-for-test', fetchPrinter });
    const response = await fetch(`${base}/status`, { headers: { origin } });
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe(origin);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ state: 'printing', filename: 'cale.gcode', progress: 51 });
    expect(fetchPrinter).toHaveBeenCalledWith(
      new URL('/printer/objects/query?webhooks=state&print_stats=state,filename&virtual_sdcard=progress&display_status=progress', printerUrl),
      expect.objectContaining({ method: 'GET', redirect: 'error', headers: { Accept: 'application/json', 'X-Api-Key': 'key-for-test' } }),
    );
  });

  it('réserve la route de lecture à l’origine du site et accepte le précontrôle correspondant', async () => {
    const fetchPrinter = vi.fn();
    const base = await bridge({ fetchPrinter });
    expect((await fetch(`${base}/status`, { headers: { origin: 'https://other.example' } })).status).toBe(403);
    expect((await fetch(`${base}/status`, { headers: { origin }, method: 'POST' })).status).toBe(405);
    expect((await fetch(`${base}/unknown`, { headers: { origin } })).status).toBe(404);
    const response = await fetch(`${base}/status`, { method: 'OPTIONS', headers: {
      origin, 'access-control-request-method': 'GET', 'access-control-request-private-network': 'true',
    } });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-methods')).toBe('GET');
    expect(response.headers.get('access-control-allow-private-network')).toBe('true');
    expect(fetchPrinter).not.toHaveBeenCalled();
  });

  it('distingue la K2 hors ligne d’un refus d’authentification Moonraker', async () => {
    const fetchPrinter = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({}, { status: 401 }));
    const base = await bridge({ fetchPrinter });
    const getStatus = () => fetch(`${base}/status`, { headers: { origin } });
    const offline = await getStatus();
    expect(offline.status).toBe(503);
    await expect(offline.json()).resolves.toEqual({ error: 'moonraker-offline' });
    const unauthorized = await getStatus();
    expect(unauthorized.status).toBe(503);
    await expect(unauthorized.json()).resolves.toEqual({ error: 'moonraker-auth' });
  });

  it('protège la webcam par le code local et transmet la négociation WebRTC à la K2', async () => {
    const answer = { type: 'answer', sdp: 'v=0\r\na=candidate:1 1 UDP 1 192.168.1.114 5000 typ host\r\n' };
    const fetchPrinter = vi.fn().mockResolvedValue(new Response(Buffer.from(JSON.stringify(answer)).toString('base64')));
    const base = await bridge({ cameraCode: 'test-local', fetchPrinter, findLocalAddress: async () => '192.168.1.89' });
    const offer = { type: 'offer', sdp: 'v=0\r\na=candidate:3090 1 udp 2113937151 c98be017-f751-4e33-962a-b8533634dfa2.local 64240 typ host\r\n' };
    const request = headers => fetch(`${base}/camera`, {
      method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(offer),
    });
    expect((await request({ origin })).status).toBe(401);
    expect((await request({ origin, authorization: 'Bearer test-faux!' })).status).toBe(401);
    expect((await request({ origin: 'https://other.example', authorization: 'Bearer test-local' })).status).toBe(403);
    expect((await fetch(`${base}/camera`, { headers: { origin, authorization: 'Bearer test-local' } })).status).toBe(405);
    expect(fetchPrinter).not.toHaveBeenCalled();

    const response = await request({ origin, authorization: 'Bearer test-local' });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual(answer);
    const [url, init] = fetchPrinter.mock.calls[0];
    expect(url).toEqual(new URL('http://printer.local:8000/call/webrtc_local'));
    expect(init).toMatchObject({ method: 'POST', redirect: 'error' });
    const sent = JSON.parse(Buffer.from(init.body, 'base64').toString('utf8'));
    expect(sent.type).toBe('offer');
    expect(sent.sdp).toContain('udp 2113937151 192.168.1.89 64240 typ host');
    expect(sent.sdp).not.toContain('.local');
  });

  it('autorise le précontrôle caméra et refuse une offre ou une réponse invalide', async () => {
    const fetchPrinter = vi.fn().mockResolvedValue(new Response('<html>configuration</html>'));
    const base = await bridge({ cameraCode: 'test-local', fetchPrinter, findLocalAddress: async () => '192.168.1.89' });
    const preflight = await fetch(`${base}/camera`, { method: 'OPTIONS', headers: {
      origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type',
    } });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-methods')).toBe('POST');
    expect(preflight.headers.get('access-control-allow-headers')).toBe('Authorization, Content-Type');
    const post = body => fetch(`${base}/camera`, {
      method: 'POST', headers: { origin, authorization: 'Bearer test-local', 'content-type': 'application/json' }, body,
    });
    expect((await post('{"type":"answer","sdp":"v=0"}')).status).toBe(400);
    expect(fetchPrinter).not.toHaveBeenCalled();
    expect((await post('{"type":"offer","sdp":"v=0"}')).status).toBe(502);
  });
});
