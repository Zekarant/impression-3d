import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { activePromotion, configuredPromotions, isValidPromotion } from '../lib/promotions';

export function useActivePromotions(pricing) {
  const offers = useMemo(() => configuredPromotions(pricing).filter(offer => offer?.enabled !== false && isValidPromotion(offer)), [pricing]);
  const subscribe = useCallback((notify) => {
    if (!offers.length) return () => {};
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      notify();
      const now = Date.now();
      const next = Math.min(...offers.flatMap(offer => [offer.startsAt, offer.endsAt]).filter(date => date > now));
      if (Number.isFinite(next)) timer = setTimeout(refresh, Math.min(next - now, 2_147_483_647));
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [offers]);
  // Un instantané primitif reste stable entre deux changements d’offres.
  const snapshot = useCallback(() => {
    const now = Date.now();
    return offers.map(offer => activePromotion(offer, now) ? '1' : '0').join('');
  }, [offers]);
  const mask = useSyncExternalStore(subscribe, snapshot);
  return offers.filter((_, index) => mask[index] === '1');
}
