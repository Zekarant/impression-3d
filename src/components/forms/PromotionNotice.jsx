import { Tag } from 'lucide-react';
import { promotionLabel } from '../../lib/promotions';

export default function PromotionNotice({ promotion }) {
  if (!promotion) return null;
  const end = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(promotion.endsAt);
  return (
    <aside className="flex items-start gap-3 rounded-xl border border-violet-200 bg-violet-50 p-4 text-violet-950" aria-label="Promotion en cours">
      <Tag className="mt-0.5 size-5 shrink-0 text-violet-700" aria-hidden="true" />
      <div>
        <p className="font-semibold">{promotionLabel(promotion)}</p>
        <p className="mt-1 text-sm">
          Jusqu’au <time dateTime={new Date(promotion.endsAt).toISOString()}>{end}</time>.
          {promotion.type === 'free' && ' Les exemplaires offerts sont compris dans la quantité demandée.'}
        </p>
      </div>
    </aside>
  );
}
