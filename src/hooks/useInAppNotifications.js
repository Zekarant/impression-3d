import { useMemo, useSyncExternalStore } from 'react';
import { buildInAppNotifications, parseReadNotifications } from '../lib/in-app-notifications';

const READ_CHANGED = 'impression3d:notifications-read';
const sessionReadState = new Map();

function subscribe(onChange) {
  window.addEventListener('storage', onChange);
  window.addEventListener(READ_CHANGED, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(READ_CHANGED, onChange);
  };
}

function readSnapshot(storageKey) {
  if (!storageKey) return null;
  if (sessionReadState.has(storageKey)) return sessionReadState.get(storageKey);
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export function useInAppNotifications(requests, uid) {
  const storageKey = uid ? `impression3d:notifications-read:${uid}` : null;
  const snapshot = useSyncExternalStore(subscribe, () => readSnapshot(storageKey), () => null);
  const entries = useMemo(
    () => buildInAppNotifications(requests, uid, parseReadNotifications(snapshot)),
    [requests, uid, snapshot],
  );

  const markRead = (keys) => {
    if (!storageKey) return;
    const read = parseReadNotifications(readSnapshot(storageKey));
    for (const key of keys) read.add(key);
    const next = JSON.stringify([...read]);
    try {
      window.localStorage.setItem(storageKey, next);
      sessionReadState.delete(storageKey);
    } catch {
      sessionReadState.set(storageKey, next);
    }
    window.dispatchEvent(new Event(READ_CHANGED));
  };

  return { entries, markRead, unreadCount: entries.filter(entry => !entry.read).length };
}
