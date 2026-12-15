import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('ignore une ancienne variable cliente de webhook et utilise seulement la configuration locale explicite', async () => {
  const fetch = vi.fn(async () => ({ ok: true }));
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('window', { location: { href: 'http://localhost:5173/?token=privé#nouvelle-demande' } });
  vi.stubEnv('VITE_DEFAULT_WEBHOOK_URL', 'https://example.invalid/old');
  const { notifyWebhook } = await import('./webhook');
  await notifyWebhook('');
  expect(fetch).not.toHaveBeenCalled();

  await notifyWebhook('https://example.invalid/local');
  const alert = 'Nouvelle demande d’impression\nhttp://localhost:5173/#admin/demandes';
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    'https://example.invalid/local', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ content: alert, text: alert }),
    }),
  );
});
