import { createServer } from 'node:http';
import { Buffer } from 'node:buffer';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import process from 'node:process';
import { createSocket } from 'node:dgram';
import { pathToFileURL } from 'node:url';
import { BRIDGE_HOST, BRIDGE_PATH, BRIDGE_PORT, parseMoonrakerStatus } from '../src/lib/moonraker.js';
import { CAMERA_PATH } from '../src/lib/webcam.js';

const SITE_ORIGIN = 'https://impression-3d.vercel.app';
const MAX_SDP = 32 * 1024;
const PRINTER_QUERY = '/printer/objects/query?webhooks=state&print_stats=state,filename&virtual_sdcard=progress&display_status=progress';

function originOf(input) {
  const url = new URL(input);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
    url.pathname !== '/' || url.search || url.hash) {
    throw new TypeError('Indique une adresse HTTP(S) avec son port, sans chemin ni identifiants.');
  }
  return url.origin;
}

function describeError(error) {
  const cause = error?.cause;
  const detail = cause?.code ?? cause?.message;
  return [error?.name === 'AbortError' || error?.name === 'TimeoutError' ? 'délai dépassé' : error?.message, detail]
    .filter(Boolean).join(' – ');
}

// Adresse IPv4 de ce PC sur le réseau qui mène à la K2 (aucun paquet n'est envoyé).
export function localAddressTo(host) {
  return new Promise((resolveAddress, reject) => {
    const socket = createSocket('udp4');
    socket.once('error', error => { socket.close(); reject(error); });
    socket.connect(9, host, () => {
      const { address } = socket.address();
      socket.close();
      resolveAddress(address);
    });
  });
}

// Chrome masque les adresses locales derrière des noms mDNS que la K2 ne sait pas résoudre.
export function exposeLocalCandidates(sdp, address) {
  return sdp.replace(/^(a=candidate:\S+ \d+ \S+ \d+ )[0-9a-f-]+\.local( )/gim, `$1${address}$2`);
}

const isSdp = (value, type) => value?.type === type && typeof value.sdp === 'string' &&
  value.sdp.startsWith('v=0') && value.sdp.length <= MAX_SDP;

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_SDP * 2) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

export function createMoonrakerBridge({
  printerUrl, siteOrigin = SITE_ORIGIN, apiKey, webrtcUrl, cameraCode, fetchPrinter = fetch,
  findLocalAddress = localAddressTo, log = () => {},
}) {
  const endpoint = new URL(PRINTER_QUERY, originOf(printerUrl));
  const camera = new URL(webrtcUrl || `http://${endpoint.hostname}:8000/call/webrtc_local`);
  if (!['http:', 'https:'].includes(camera.protocol) || camera.username || camera.password || camera.hash) {
    throw new TypeError('Indique une URL HTTP(S) sans identifiants pour K2_WEBRTC_URL.');
  }
  const cameraAuthorization = cameraCode ? Buffer.from(`Bearer ${cameraCode}`) : null;
  const allowedOrigin = originOf(siteOrigin);
  let reading;
  let lastPrinterError;

  // Le relais transmet seulement la négociation WebRTC : la vidéo va directement de la K2 au navigateur.
  async function sendCamera(req, res, send) {
    const authorization = Buffer.from(req.headers.authorization ?? '');
    if (!cameraAuthorization || authorization.length !== cameraAuthorization.length ||
        !timingSafeEqual(authorization, cameraAuthorization)) {
      log('[caméra] Code webcam refusé : recopie le code affiché ci-dessus.');
      return send(401, { error: 'camera-auth' });
    }
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return send(415, { error: 'camera-request' });
    const offer = await readJson(req);
    if (!isSdp(offer, 'offer')) return send(400, { error: 'camera-request' });

    log(`[caméra] Négociation WebRTC avec ${camera.href}…`);
    try {
      const address = await findLocalAddress(camera.hostname);
      const sdp = exposeLocalCandidates(offer.sdp, address);
      const response = await fetchPrinter(camera, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'text/plain' },
        body: Buffer.from(JSON.stringify({ type: 'offer', sdp })).toString('base64'),
        signal: AbortSignal.timeout(8000),
      });
      const raw = (await response.text()).trim();
      if (!response.ok) {
        log(`[caméra] La K2 répond HTTP ${response.status} sur ${camera.href}.`);
        return send(503, { error: 'camera-offline' });
      }
      let answer = null;
      try {
        answer = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
      } catch {
        // Réponse illisible, traitée ci-dessous.
      }
      if (!isSdp(answer, 'answer')) {
        log(`[caméra] Réponse WebRTC inattendue de la K2 : ${raw.slice(0, 80) || 'vide'}.`);
        return send(502, { error: 'camera-invalid' });
      }
      log(`[caméra] Réponse reçue, la vidéo arrive directement de la K2 vers ${address}.`);
      return send(200, { type: 'answer', sdp: answer.sdp });
    } catch (error) {
      log(`[caméra] Impossible de joindre ${camera.href} : ${describeError(error)}.`);
      return send(503, { error: 'camera-offline' });
    }
  }

  function printerError(error, detail) {
    // Un message par changement d’état, pas un par requête.
    if (lastPrinterError !== error) log(`[moonraker] ${detail}`);
    lastPrinterError = error;
    return { error };
  }

  async function readPrinter() {
    try {
      const response = await fetchPrinter(endpoint, {
        method: 'GET',
        redirect: 'error',
        headers: { Accept: 'application/json', ...(apiKey && { 'X-Api-Key': apiKey }) },
        signal: AbortSignal.timeout(3000),
      });
      if (response.status === 401 || response.status === 403) {
        return printerError('moonraker-auth', `Accès refusé (HTTP ${response.status}) : vérifie MOONRAKER_API_KEY.`);
      }
      if (!response.ok) return printerError('moonraker-offline', `La K2 répond HTTP ${response.status}.`);
      const status = parseMoonrakerStatus(await response.json());
      if (!status) return printerError('moonraker-invalid', 'Réponse Moonraker illisible.');
      if (lastPrinterError) log('[moonraker] Connexion rétablie.');
      lastPrinterError = null;
      return status;
    } catch (error) {
      return printerError('moonraker-offline', `Impossible de joindre ${endpoint.origin} : ${describeError(error)}.`);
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
      log(`[relais] Requête refusée depuis l’origine ${req.headers.origin ?? 'inconnue'} (attendue : ${allowedOrigin}).`);
      return send(403, { error: 'origin' });
    }
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    if (req.url !== BRIDGE_PATH && req.url !== CAMERA_PATH) return send(404, { error: 'route' });

    const method = req.url === CAMERA_PATH ? 'POST' : 'GET';
    if (req.method === 'OPTIONS' && req.headers['access-control-request-method'] === method) {
      res.setHeader('Access-Control-Allow-Methods', method);
      if (req.url === CAMERA_PATH) res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      if (req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
      }
      res.statusCode = 204;
      return res.end();
    }
    if (req.method !== method) return send(405, { error: 'method' });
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
        printerUrl, siteOrigin, cameraCode, webrtcUrl: process.env.K2_WEBRTC_URL, apiKey: process.env.MOONRAKER_API_KEY,
        log: message => console.log(`${new Date().toLocaleTimeString('fr-FR')} ${message}`),
      });
      server.on('error', () => {
        console.error(`Impossible de démarrer le relais local sur le port ${BRIDGE_PORT}.`);
        process.exitCode = 1;
      });
      server.listen(BRIDGE_PORT, BRIDGE_HOST, () => {
        console.log(`Relais K2 en écoute sur http://${BRIDGE_HOST}:${BRIDGE_PORT} pour ${siteOrigin ?? SITE_ORIGIN}.`);
        console.log(`Caméra WebRTC de la K2 : ${process.env.K2_WEBRTC_URL || `http://${new URL(printerUrl).hostname}:8000/call/webrtc_local`}`);
        console.log(`Code webcam à saisir dans l’admin : ${cameraCode}`);
      });
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
