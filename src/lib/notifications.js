// Notifications navigateur natives (API Web Notification).
//
// Notifications des changements détectés quand le site est ouvert.

export const isSupported = () =>
  typeof window !== 'undefined' && 'Notification' in window;

export const getPermission = () =>
  isSupported() ? Notification.permission : 'unsupported';

export async function requestPermission() {
  if (!isSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

// Envoie une notif. No-op si non supporté ou permission non accordée.
export function notify(title, options = {}) {
  if (!isSupported() || Notification.permission !== 'granted') return null;
  try {
    const n = new Notification(title, {
      icon: '/favicon.svg',
      ...options,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return n;
  } catch (e) {
    console.warn('notify failed:', e);
    return null;
  }
}
