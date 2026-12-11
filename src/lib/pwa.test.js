import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { VIEW_LINKS } from '../constants/views';

const publicFile = path => readFileSync(new URL(`../../public${path}`, import.meta.url));
const workerSource = publicFile('/sw.js').toString('utf8');
const origin = 'https://impression.example';

function worker() {
  const listeners = new Map();
  const add = vi.fn();
  const caches = {
    open: vi.fn().mockResolvedValue({ add }),
    keys: vi.fn().mockResolvedValue(['impression-3d-offline-v0', 'impression-3d-offline-v1', 'other-app']),
    delete: vi.fn(),
    match: vi.fn(),
  };
  const fetch = vi.fn();
  const claim = vi.fn();
  const showNotification = vi.fn();
  const skipWaiting = vi.fn();
  const matchAll = vi.fn().mockResolvedValue([]);
  const openWindow = vi.fn();
  runInNewContext(workerSource, {
    self: {
      location: { origin },
      skipWaiting,
      clients: { claim, matchAll, openWindow },
      registration: { showNotification },
      addEventListener: (type, listener) => listeners.set(type, listener),
    },
    caches, fetch, URL, Response,
  });
  return { listeners, add, caches, fetch, claim, showNotification, skipWaiting, matchAll, openWindow };
}

describe('application installable', () => {
  it('ouvre directement Mes demandes et fournit des icônes aux dimensions déclarées', () => {
    const manifest = JSON.parse(publicFile('/pwa/manifest.webmanifest'));
    expect(manifest).toMatchObject({ scope: '/', display: 'standalone', start_url: `/${VIEW_LINKS.mine}` });
    expect(manifest.shortcuts).toContainEqual(expect.objectContaining({ name: 'Mes demandes', url: manifest.start_url }));
    for (const [path, size] of [['/pwa/icon-192.png', 192], ['/pwa/icon-512.png', 512], ['/pwa/apple-touch-icon.png', 180]]) {
      const png = publicFile(path);
      expect(png.toString('ascii', 1, 4)).toBe('PNG');
      expect(png.readUInt32BE(16)).toBe(size);
      expect(png.readUInt32BE(20)).toBe(size);
      if (size !== 180) expect(manifest.icons).toContainEqual(expect.objectContaining({ src: path, sizes: `${size}x${size}` }));
    }
  });

  it('met en cache la page hors connexion et conserve les caches des autres applications', async () => {
    const { listeners, add, caches, claim, skipWaiting } = worker();
    const waitUntil = vi.fn();
    listeners.get('install')({ waitUntil });
    await waitUntil.mock.calls[0][0];
    expect(caches.open).toHaveBeenCalledWith('impression-3d-offline-v1');
    expect(add).toHaveBeenCalledExactlyOnceWith('/pwa/offline.html');
    expect(skipWaiting).toHaveBeenCalledOnce();

    listeners.get('activate')({ waitUntil });
    await waitUntil.mock.calls[1][0];
    expect(caches.delete).toHaveBeenCalledExactlyOnceWith('impression-3d-offline-v0');
    expect(claim).toHaveBeenCalledOnce();
  });

  it('privilégie la navigation réseau et affiche la page hors connexion en cas de panne', async () => {
    const { listeners, caches, fetch } = worker();
    const online = new Response('application');
    const offline = new Response('hors connexion');
    fetch.mockResolvedValueOnce(online).mockRejectedValueOnce(new TypeError('Offline'));
    caches.match.mockResolvedValue(offline);
    const request = { url: `${origin}/${VIEW_LINKS.mine}`, mode: 'navigate', method: 'GET' };
    const respondWith = vi.fn();

    listeners.get('fetch')({ request, respondWith });
    await expect(respondWith.mock.calls[0][0]).resolves.toBe(online);
    expect(caches.match).not.toHaveBeenCalled();
    listeners.get('fetch')({ request, respondWith });
    await expect(respondWith.mock.calls[1][0]).resolves.toBe(offline);
    expect(caches.match).toHaveBeenCalledExactlyOnceWith('/pwa/offline.html', { cacheName: 'impression-3d-offline-v1' });
  });

  it('laisse passer les API, pièces jointes, requêtes externes et écritures', () => {
    const { listeners, caches, fetch } = worker();
    const respondWith = vi.fn();
    for (const [url, mode, method] of [
      [`${origin}/api/notify`, 'navigate', 'GET'],
      [`${origin}/`, 'navigate', 'POST'],
      [`${origin}/pieces/modele.stl`, 'same-origin', 'GET'],
      ['https://firestore.googleapis.com/v1/projects/test', 'cors', 'GET'],
      ['https://accounts.google.com/', 'navigate', 'GET'],
    ]) {
      listeners.get('fetch')({ request: { url, mode, method }, respondWith });
    }
    expect(respondWith).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(caches.match).not.toHaveBeenCalled();
  });
});

describe('notifications push', () => {
  it.each([['quote_sent', 'Nouveau devis'], ['printing', 'Impression lancée'], ['ready', 'Ta pièce est prête'],
    ['rejected', 'Demande refusée'], ['picked_up', 'Qu’as-tu pensé de ta pièce ?']])('affiche %s depuis le service worker', async (event, title) => {
    const { listeners, showNotification } = worker();
    const waitUntil = vi.fn();
    listeners.get('push')({ data: { json: () => ({ event, requestId: 'req_1', title: 'texte ignoré' }) }, waitUntil });
    await waitUntil.mock.calls[0][0];
    expect(showNotification).toHaveBeenCalledExactlyOnceWith(title, expect.objectContaining({ tag: `${event}-req_1` }));
  });

  it('ouvre uniquement Mes demandes au clic ou remet sa fenêtre au premier plan', async () => {
    const { listeners, matchAll, openWindow } = worker();
    const close = vi.fn();
    const waitUntil = vi.fn();
    const click = () => listeners.get('notificationclick')({ notification: { close, data: 'https://example.net' }, waitUntil });
    const url = `${origin}/${VIEW_LINKS.mine}`;
    click();
    await waitUntil.mock.calls[0][0];
    expect(openWindow).toHaveBeenCalledExactlyOnceWith(url);
    const focus = vi.fn();
    matchAll.mockResolvedValue([{ url, focus }]);
    click();
    await waitUntil.mock.calls[1][0];
    expect(focus).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledTimes(2);
    expect(openWindow).toHaveBeenCalledOnce();
  });
});
