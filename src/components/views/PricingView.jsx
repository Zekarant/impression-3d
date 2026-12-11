import { ArrowRight } from 'lucide-react';
import PriceGrid from '../forms/PriceGrid';
import PromotionNotice from '../forms/PromotionNotice';
import { VIEW_LINKS } from '../../constants/views';

export default function PricingView({ pricing, promotion }) {
  return (
    <div className="space-y-8">
      <header className="atelier-page-heading">
        <h1 className="atelier-display text-4xl sm:text-5xl font-bold">Tarifs d’impression</h1>
        <p>Le prix dépend du filament utilisé et du temps machine. Tu peux consulter le montant final du devis avant la mise en file.</p>
      </header>
      <PromotionNotice promotion={promotion} />
      <PriceGrid pricing={pricing} />
      <section className="atelier-pricing-cta">
        <div>
          <h2 className="atelier-display text-2xl font-bold">Tu as un modèle à imprimer&nbsp;?</h2>
          <p>Ajoute un fichier ou un lien pour recevoir ton devis.</p>
        </div>
        <a className="btn btn-primary" href={VIEW_LINKS.new}>Demander une impression <ArrowRight size={17} aria-hidden="true" /></a>
      </section>
    </div>
  );
}
