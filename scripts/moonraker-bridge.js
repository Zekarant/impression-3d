import { createServer } from 'node:http';
import { resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { BRIDGE_HOST, BRIDGE_PATH, BRIDGE_PORT, parseMoonrakerStatus } from '../src/lib/moonraker.js';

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

export function createMoonrakerBridge({ printerUrl, siteOrigin = SITE_ORIGIN, apiKey, fetchPrinter = fetch }) {
  const endpoint = new URL(PRINTER_QUERY, originOf(printerUrl));
  const allowedOrigin = originOf(siteOrigin);
  let reading;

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
    if (req.url !== BRIDGE_PATH) return send(404, { error: 'route' });

    if (req.method === 'OPTIONS' && req.headers['access-control-request-method'] === 'GET') {
      res.setHeader('Access-Control-Allow-Methods', 'GET');
      if (req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
      }
      res.statusCode = 204;
      return res.end();
    }
    if (req.method !== 'GET') return send(405, { error: 'method' });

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
      const server = createMoonrakerBridge({ printerUrl, siteOrigin, apiKey: process.env.MOONRAKER_API_KEY });
      server.on('error', () => {
        console.error(`Impossible de démarrer le relais local sur le port ${BRIDGE_PORT}.`);
        process.exitCode = 1;
      });
      server.listen(BRIDGE_PORT, BRIDGE_HOST, () => {
        console.log(`Relais K2 en écoute sur http://${BRIDGE_HOST}:${BRIDGE_PORT} pour ${siteOrigin ?? SITE_ORIGIN}.`);
      });
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
