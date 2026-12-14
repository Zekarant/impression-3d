import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('ignore une ancienne variable cliente de webhook et utilise seulement la configuration locale explicite', async () => {
  const fetch = vi.fn(async () => ({ ok: true }));
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('VITE_DEFAULT_WEBHOOK_URL', 'https://example.invalid/old');
  const { notifyWebhook } = await import('./webhook');
  await notifyWebhook('', { partName: 'Pièce' });
  expect(fetch).not.toHaveBeenCalled();

  await notifyWebhook('https://example.invalid/local', { partName: 'Pièce' });
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    'https://example.invalid/local', expect.objectContaining({ method: 'POST' }),
  );
});
