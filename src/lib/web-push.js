import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { auth, db, isFirebaseEnabled } from '../firebase/config';

const KEY = 'impression-3d-push-owner';
const publicKey = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY?.trim();

function pushError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function decodePublicKey(value) {
  if (!/^[\w-]{87}=?$/.test(value ?? '')) throw pushError('push-invalid-key');
  const bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
  if (bytes[0] !== 4 || bytes.length !== 65) throw pushError('push-invalid-key');
  return bytes;
}

export function webPushErrorMessage(error, enabled, permission) {
  if (permission === 'denied') return 'Autorise les notifications dans les réglages de ton navigateur, puis réessaie.';
  switch (typeof error.code === 'string' ? error.code : error.name) {
    case 'push-invalid-key':
    case 'InvalidAccessError':
      return 'La clé publique VAPID du site est invalide.';
    case 'push-renew':
      return 'L’ancien abonnement a été retiré. Clique de nouveau sur Activer.';
    case 'permission-denied':
      return 'Firestore a refusé l’enregistrement. Vérifie que les règles des abonnements push sont publiées.';
    case 'push-signed-out':
      return 'Reconnecte-toi pour activer les notifications.';
    case 'NotAllowedError':
      return 'Le navigateur n’a pas autorisé les notifications. Réessaie et accepte la demande d’autorisation.';
    case 'AbortError':
      return 'Le service de notifications du navigateur est indisponible. Réessaie dans Chrome ou Edge.';
    default:
      return enabled ? 'Impossible de désactiver les notifications. Réessaie.'
        : 'Impossible d’activer les notifications sur cet appareil. Réessaie.';
  }
}

export function supportsWebPush() {
  return Boolean(import.meta.env.PROD && isFirebaseEnabled && publicKey && window.isSecureContext
    && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
}

export function hasWebPush(uid) {
  try {
    return Boolean(uid && localStorage.getItem(KEY) === uid);
  } catch {
    return false;
  }
}

async function subscriptionRef(uid, endpoint) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  const id = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  return doc(db, 'pushSubscriptions', uid, 'devices', id);
}

export async function activateWebPush(uid, registration) {
  const applicationServerKey = decodePublicKey(publicKey);
  // Appelé depuis le clic pour que Safari puisse demander l’autorisation.
  let subscription;
  try {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  } catch (error) {
    if (error.name !== 'InvalidStateError') throw error;
    const old = await registration.pushManager.getSubscription();
    const oldKey = old?.options?.applicationServerKey;
    if (!oldKey) throw error;
    const sameKey = oldKey.byteLength === applicationServerKey.length
      && new Uint8Array(oldKey).every((byte, i) => byte === applicationServerKey[i]);
    if (sameKey) throw error;

    await old.unsubscribe();
    if (hasWebPush(uid)) localStorage.removeItem(KEY);
    // Un nouveau clic conserve le geste utilisateur exigé à l’inscription.
    throw pushError('push-renew');
  }
  try {
    if (auth.currentUser?.uid !== uid) throw pushError('push-signed-out');
    const { endpoint, keys } = subscription.toJSON();
    const ref = await subscriptionRef(uid, endpoint);
    await setDoc(ref, { endpoint, p256dh: keys.p256dh, auth: keys.auth });
    if (auth.currentUser?.uid !== uid) throw pushError('push-signed-out');
    localStorage.setItem(KEY, uid);
  } catch (error) {
    await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function deactivateWebPush(uid, registration) {
  if (!hasWebPush(uid)) return;
  const worker = registration ?? await navigator.serviceWorker.getRegistration();
  const subscription = await worker?.pushManager.getSubscription();
  if (!subscription) {
    localStorage.removeItem(KEY);
    return;
  }
  const ref = await subscriptionRef(uid, subscription.endpoint);
  // Il suffit de révoquer l’un des deux côtés pour arrêter la distribution.
  await Promise.any([deleteDoc(ref), subscription.unsubscribe()]);
  if (hasWebPush(uid)) localStorage.removeItem(KEY);
}
