import { useCallback, useSyncExternalStore } from 'react';
import { activePromotion, isValidPromotion } from '../lib/promotions';

export function useActivePromotion(promotion) {
  const subscribe = useCallback((notify) => {
    if (!isValidPromotion(promotion)) return () => {};
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      notify();
      const now = Date.now();
      const next = now < promotion.startsAt ? promotion.startsAt : promotion.endsAt;
      if (next > now) timer = setTimeout(refresh, Math.min(next - now, 2_147_483_647));
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [promotion]);
  const snapshot = useCallback(() => activePromotion(promotion), [promotion]);
  return useSyncExternalStore(subscribe, snapshot);
}
