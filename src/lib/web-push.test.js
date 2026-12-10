import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const firestore = vi.hoisted(() => ({ setDoc: vi.fn(), doc: vi.fn(() => 'device') }));
vi.mock('firebase/firestore', () => ({ ...firestore, deleteDoc: vi.fn() }));
vi.mock('../firebase/config', () => ({
  auth: { currentUser: { uid: 'tester' } }, db: {}, isFirebaseEnabled: true,
}));

const uid = 'tester';
const publicKeyBytes = Uint8Array.from([4, ...Array(64).fill(42)]);
const publicKey = btoa(String.fromCharCode(...publicKeyBytes)).replace(/=$/, '');

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_WEB_PUSH_PUBLIC_KEY', publicKey);
  vi.stubGlobal('localStorage', { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() });
  firestore.setDoc.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('activation du push', () => {
  it('ne contacte pas le navigateur si la clé publique est mal renseignée', async () => {
    vi.stubEnv('VITE_WEB_PUSH_PUBLIC_KEY', 'incorrecte');
    const { activateWebPush } = await import('./web-push');
    const subscribe = vi.fn();
    await expect(activateWebPush(uid, { pushManager: { subscribe } })).rejects.toMatchObject({ code: 'push-invalid-key' });
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('retire un ancien abonnement lié à une autre clé et attend le prochain clic', async () => {
    const { activateWebPush } = await import('./web-push');
    const subscribe = vi.fn().mockRejectedValue(new DOMException('different key', 'InvalidStateError'));
    const unsubscribe = vi.fn().mockResolvedValue(true);
    const old = { options: { applicationServerKey: Uint8Array.from(publicKeyBytes, byte => byte + 1).buffer }, unsubscribe };
    const pushManager = { subscribe, getSubscription: vi.fn().mockResolvedValue(old) };

    await expect(activateWebPush(uid, { pushManager })).rejects.toMatchObject({ code: 'push-renew' });
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(subscribe).toHaveBeenCalledExactlyOnceWith({ userVisibleOnly: true, applicationServerKey: publicKeyBytes });
    expect(firestore.setDoc).not.toHaveBeenCalled();
  });

  it('distingue un refus Firestore d’une erreur de disponibilité du navigateur', async () => {
    const { activateWebPush, webPushErrorMessage } = await import('./web-push');
    const error = Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
    firestore.setDoc.mockRejectedValue(error);
    const subscription = {
      toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/fixture', keys: { p256dh: 'public', auth: 'auth' } }),
      unsubscribe: vi.fn().mockResolvedValue(true),
    };
    const pushManager = { subscribe: vi.fn().mockResolvedValue(subscription) };
    await expect(activateWebPush(uid, { pushManager })).rejects.toBe(error);
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    expect(webPushErrorMessage(error, false, 'granted')).toContain('Firestore a refusé');
    expect(webPushErrorMessage(new DOMException('unavailable', 'AbortError'), false, 'granted'))
      .toContain('service de notifications du navigateur est indisponible');
  });
});
