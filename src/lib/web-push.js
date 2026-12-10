import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { auth, db, isFirebaseEnabled } from '../firebase/config';

const KEY = 'impression-3d-push-owner';
const publicKey = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY;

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
  const applicationServerKey = Uint8Array.from(
    atob(publicKey.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0),
  );
  // Appelé depuis le clic pour que Safari puisse demander l’autorisation.
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  try {
    if (auth.currentUser?.uid !== uid) throw new Error('Utilisateur déconnecté');
    const { endpoint, keys } = subscription.toJSON();
    const ref = await subscriptionRef(uid, endpoint);
    await setDoc(ref, { endpoint, p256dh: keys.p256dh, auth: keys.auth });
    if (auth.currentUser?.uid !== uid) throw new Error('Utilisateur déconnecté');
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
