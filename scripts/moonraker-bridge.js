import { createServer } from 'node:http';
import { Buffer } from 'node:buffer';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import process from 'node:process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { BRIDGE_HOST, BRIDGE_PATH, BRIDGE_PORT, parseMoonrakerStatus } from '../src/lib/moonraker.js';
import { CAMERA_PATH } from '../src/lib/webcam.js';

const SITE_ORIGIN = 'https://impression-3d.vercel.app';
const PRINTER_QUERY = '/printer/objects/query?webhooks=state&print_stats=state,filename&virtual_sdcard=progress&display_status=progress';

function originOf(input) {
  const url = new URL(input);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
    url.pathname !== '/' || url.search || url.hash) {
    throw new TypeError('Indique une adresse HTTP(S) avec son port, sans chemin ni identifiants.');
  }
  return url.origin;
}

export function createMoonrakerBridge({ printerUrl, siteOrigin = SITE_ORIGIN, apiKey, cameraUrl, cameraCode, fetchPrinter = fetch }) {
  const endpoint = new URL(PRINTER_QUERY, originOf(printerUrl));
  const camera = new URL(cameraUrl || '/webcam/?action=stream', endpoint.origin);
  if (!['http:', 'https:'].includes(camera.protocol) || camera.username || camera.password || camera.hash) {
    throw new TypeError('Indique une URL de flux HTTP(S) sans identifiants pour K2_CAMERA_URL.');
  }
  const cameraAuthorization = cameraCode ? Buffer.from(`Bearer ${cameraCode}`) : null;
  const allowedOrigin = originOf(siteOrigin);
  let reading;

  async function sendCamera(req, res, send) {
    const authorization = Buffer.from(req.headers.authorization ?? '');
    if (!cameraAuthorization || authorization.length !== cameraAuthorization.length ||
        !timingSafeEqual(authorization, cameraAuthorization)) return send(401, { error: 'camera-auth' });
    const controller = new AbortController();
    const cancel = () => controller.abort();
    res.once('close', cancel);
    const timer = setTimeout(cancel, 12000);
    try {
      const stream = await fetchPrinter(camera, {
        headers: { Accept: 'multipart/x-mixed-replace' }, redirect: 'error', signal: controller.signal,
      });
      clearTimeout(timer);
      const type = stream.headers.get('content-type');
      if (!stream.ok || !stream.body) {
        await stream.body?.cancel();
        return send(503, { error: 'camera-offline' });
      }
      if (!/^multipart\/x-mixed-replace\s*;.*\bboundary=/i.test(type ?? '')) {
        await stream.body.cancel();
        return send(415, { error: 'camera-format' });
      }
      res.setHeader('Content-Type', type);
      await pipeline(Readable.fromWeb(stream.body), res, { signal: controller.signal });
    } catch {
      if (!res.headersSent && !res.destroyed) send(503, { error: 'camera-offline' });
    } finally {
      clearTimeout(timer);
      res.off('close', cancel);
    }
  }

  async function readPrinter() {
    try {
      const response = await fetchPrinter(endpoint, {
        method: 'GET',
        redirect: 'error',
        headers: { Accept: 'application/json', ...(apiKey && { 'X-Api-Key': apiKey }) },
        signal: AbortSignal.timeout(3000),
      });
      if (response.status === 401 || response.status === 403) return { error: 'moonraker-auth' };
      if (!response.ok) return { error: 'moonraker-offline' };
      return parseMoonrakerStatus(await response.json()) ?? { error: 'moonraker-invalid' };
    } catch {
      return { error: 'moonraker-offline' };
    }
  }

  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');
    const send = (code, payload) => {
      res.statusCode = code;
      res.end(JSON.stringify(payload));
    };

    if (req.headers.host !== `${BRIDGE_HOST}:${server.address().port}` || req.headers.origin !== allowedOrigin) {
      return send(403, { error: 'origin' });
    }
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    if (req.url !== BRIDGE_PATH && req.url !== CAMERA_PATH) return send(404, { error: 'route' });

    if (req.method === 'OPTIONS' && req.headers['access-control-request-method'] === 'GET') {
      res.setHeader('Access-Control-Allow-Methods', 'GET');
      if (req.url === CAMERA_PATH) res.setHeader('Access-Control-Allow-Headers', 'Authorization');
      if (req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
      }
      res.statusCode = 204;
      return res.end();
    }
    if (req.method !== 'GET') return send(405, { error: 'method' });
    if (req.url === CAMERA_PATH) return sendCamera(req, res, send);

    // Deux onglets peuvent demander la même mesure en même temps.
    reading ??= readPrinter().finally(() => { reading = null; });
    const snapshot = await reading;
    return send(snapshot.error ? 503 : 200, snapshot);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , printerUrl, siteOrigin] = process.argv;
  if (!printerUrl) {
    console.error('Utilisation : npm run printer:bridge -- http://ADRESSE-DE-LA-K2:4408 [origine-du-site]');
    process.exitCode = 1;
  } else {
    try {
      const cameraCode = randomBytes(18).toString('base64url');
      const server = createMoonrakerBridge({
        printerUrl, siteOrigin, cameraCode, cameraUrl: process.env.K2_CAMERA_URL, apiKey: process.env.MOONRAKER_API_KEY,
      });
      server.on('error', () => {
        console.error(`Impossible de démarrer le relais local sur le port ${BRIDGE_PORT}.`);
        process.exitCode = 1;
      });
      server.listen(BRIDGE_PORT, BRIDGE_HOST, () => {
        console.log(`Relais K2 en écoute sur http://${BRIDGE_HOST}:${BRIDGE_PORT} pour ${siteOrigin ?? SITE_ORIGIN}.`);
        console.log(`Code webcam à saisir dans l’admin : ${cameraCode}`);
      });
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
