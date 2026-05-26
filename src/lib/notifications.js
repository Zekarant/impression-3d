// Notifications navigateur natives (API Web Notification).
//
// Pas de service worker → les notifs n'apparaissent que si l'onglet est
// ouvert (au premier plan ou en arrière-plan). Une vraie notif push
// "fermée" nécessiterait FCM + service worker, hors scope de cette V2.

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
