import { Tag } from 'lucide-react';
import { promotionLabel } from '../../lib/promotions';

const endDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

export default function PromotionNotice({ promotions }) {
  if (!promotions?.length) return null;
  return (
    <aside className="overflow-hidden rounded-xl border border-violet-200 bg-violet-50 text-violet-950" aria-label="Offres en cours">
      <div className="flex items-center gap-2 bg-violet-800 px-4 py-2.5 font-semibold text-white">
        <Tag className="size-4 shrink-0" aria-hidden="true" />
        {promotions.length === 1 ? 'Offre en cours' : 'Offres en cours'}
      </div>
      <ul className="grid gap-px bg-violet-200 sm:grid-cols-2">
        {promotions.map((offer, index) => (
          <li key={index} className={`bg-violet-50 p-4 ${promotions.length === 1 ? 'sm:col-span-2' : ''}`}>
            <p className="text-lg font-bold">{promotionLabel(offer)}</p>
            <p className="mt-1 text-sm">
              Jusqu’au <time dateTime={new Date(offer.endsAt).toISOString()}>{endDate.format(offer.endsAt)}</time>.
              {offer.type === 'free' && ' Les exemplaires offerts sont compris dans la quantité demandée.'}
            </p>
          </li>
        ))}
      </ul>
      {promotions.length > 1 && <p className="border-t border-violet-200 px-4 py-2 text-sm">La meilleure offre éligible s’applique automatiquement.</p>}
    </aside>
  );
}
