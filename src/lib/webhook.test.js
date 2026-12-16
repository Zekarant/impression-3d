import { afterEach, expect, it, vi } from 'vitest';
import { notifyNewRequest } from './webhook';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('envoie la nouvelle demande à la route serveur sans utiliser une URL de webhook cliente', async () => {
  const fetch = vi.fn(async () => Response.json({ ok: true }));
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('VITE_DEFAULT_WEBHOOK_URL', 'https://example.invalid/old');

  await expect(notifyNewRequest('firebase-token', 'r1')).resolves.toMatchObject({ ok: true });
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer firebase-token' },
    body: JSON.stringify({ requestId: 'r1', event: 'new' }),
  });
});
