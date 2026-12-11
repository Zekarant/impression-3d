import { MAX_REQUEST_QUANTITY } from './request-edits';

export function isValidPromotion(promotion) {
  if (!promotion || !Number.isFinite(promotion.startsAt) || !Number.isFinite(promotion.endsAt) ||
      promotion.endsAt <= promotion.startsAt) return false;
  const { type, value, minimumQuantity } = promotion;
  if (type === 'percent') return Number.isFinite(value) && value > 0 && value <= 100;
  return type === 'free' && Number.isInteger(value) && value > 0 &&
    Number.isInteger(minimumQuantity) && minimumQuantity <= MAX_REQUEST_QUANTITY && value <= minimumQuantity;
}

export function activePromotion(promotion, now = Date.now()) {
  return isValidPromotion(promotion) && promotion.startsAt <= now && now < promotion.endsAt ? promotion : null;
}

export function promotionLabel(promotion) {
  const { type, value, minimumQuantity } = promotion;
  if (type === 'percent') return `−${value.toLocaleString('fr-FR')} % sur l’impression`;
  return `${value} ${value === 1 ? 'exemplaire offert' : 'exemplaires offerts'} dès ${minimumQuantity}`;
}

function localInput(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  return new Date(timestamp - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function promotionDraft(promotion) {
  return {
    enabled: Boolean(promotion),
    type: promotion?.type ?? 'percent',
    percent: promotion?.type === 'percent' ? String(promotion.value) : '',
    free: promotion?.type === 'free' ? String(promotion.value) : '1',
    minimum: String(promotion?.minimumQuantity ?? 3),
    start: localInput(promotion?.startsAt),
    end: localInput(promotion?.endsAt),
  };
}

export function readPromotionDraft(draft) {
  return draft.enabled ? {
    type: draft.type,
    value: Number(draft.type === 'percent' ? draft.percent : draft.free),
    ...(draft.type === 'free' && { minimumQuantity: Number(draft.minimum) }),
    startsAt: new Date(draft.start).getTime(),
    endsAt: new Date(draft.end).getTime(),
  } : null;
}

export function priceAfterPromotion(total, quantity, promotion, now) {
  const offer = activePromotion(promotion, now);
  if (!offer || !(total > 0) || (offer.type === 'free' && quantity < offer.minimumQuantity)) return { total };
  const cents = Math.round(total * 100);
  const ratio = offer.type === 'percent' ? offer.value / 100 : offer.value / quantity;
  const discount = Math.round(cents * ratio);
  if (!discount) return { total };
  return {
    total: (cents - discount) / 100,
    promotion: { label: promotionLabel(offer), discount: discount / 100, originalTotal: cents / 100 },
  };
}
