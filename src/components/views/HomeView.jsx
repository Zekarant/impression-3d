import { ArrowRight, Star, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDate } from '../../lib/utils';
import { storage } from '../../lib/storage';
import { VIEW_LINKS } from '../../constants/views';
import QueuePauseNotice from '../request/QueuePauseNotice';
import PromotionNotice from '../forms/PromotionNotice';

const steps = [
  { title: 'Envoie ta demande', description: 'Ajoute un fichier ou un lien vers ton modèle. Si tu as seulement une idée, décris la pièce dont tu as besoin.' },
  { title: 'Confirme le prix', description: 'Le devis apparaît dans « Mes demandes ». Une fois accepté, ta pièce rejoint la file d’impression.' },
  { title: 'Suis ta pièce', description: 'Consulte l’avancement dans « Mes demandes » pour savoir quand ta pièce est prête à être récupérée.' },
];

function ReviewStars({ rating }) {
  return (
    <p className="flex items-center gap-0.5 text-violet-700" aria-label={`${rating} sur 5`}>
      {[1, 2, 3, 4, 5].map(score => (
        <Star key={score} size={15} aria-hidden="true" fill={score <= rating ? 'currentColor' : 'none'}
          className={score <= rating ? undefined : 'text-zinc-300'} />
      ))}
    </p>
  );
}

// Recalculée quand la liste des derniers avis change (nouvel avis publié ou masqué).
function useReviewSummary(reviews) {
  const [summary, setSummary] = useState(null);
  const key = reviews.map(review => `${review.id}:${review.rating}`).join(',');
  useEffect(() => {
    let active = true;
    storage.loadReviewSummary().then(next => { if (active) setSummary(next); },
      error => console.warn('Moyenne des avis indisponible :', error));
    return () => { active = false; };
  }, [key]);
  return summary;
}

const formatAverage = value => value.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function HomeReviews({ reviews }) {
  const summary = useReviewSummary(reviews);
  return (
    <section className="atelier-home-reviews col-span-full" aria-labelledby="home-reviews-title">
      <div className="atelier-section-head">
        <h2 id="home-reviews-title" className="atelier-display text-2xl font-semibold">Ce qu’en disent les demandeurs</h2>
        {summary?.count > 0 && (
          <p className="flex items-center gap-2 text-sm text-zinc-600">
            <Star size={16} aria-hidden="true" className="text-violet-700" fill="currentColor" />
            <span><strong className="text-base font-semibold text-zinc-900 tabular-nums">{formatAverage(summary.average)}</strong> sur 5</span>
            <span aria-hidden="true">·</span>
            <span>{summary.count} avis</span>
          </p>
        )}
      </div>
      <ul>
        {reviews.map(({ id, rating, comment, publishedAt }) => (
          <li key={id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ReviewStars rating={rating} />
              {publishedAt && <time dateTime={new Date(publishedAt).toISOString()} className="text-xs text-zinc-600">
                {formatDate(publishedAt, { month: 'long', year: 'numeric' })}
              </time>}
            </div>
            {comment && <blockquote className="whitespace-pre-wrap [overflow-wrap:anywhere]">{comment}</blockquote>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function HomeView({ stats, pausedUntil, promotions, reviews = [] }) {
  const waiting = stats.active - stats.printing;

  return (
    <div className="atelier-home">
      <section className="atelier-home-intro" aria-labelledby="home-title">
        <h1 id="home-title" className="atelier-display">Demander une impression 3D</h1>
        <p>Je m’appelle Colin et je m’occupe de tes impressions. Envoie-moi ton modèle ou décris ta pièce. Je te confirmerai le prix avant de lancer l’impression.</p>
        <div className="flex flex-wrap items-center gap-3">
          <a className="btn btn-primary" href={VIEW_LINKS.new}><Upload size={17} aria-hidden="true" /> Nouvelle demande</a>
          <a className="btn btn-secondary" href={VIEW_LINKS.pricing}>Voir les tarifs</a>
        </div>
      </section>

      <aside className="atelier-home-queue" aria-labelledby="home-queue-title">
        <h2 id="home-queue-title" className="text-lg font-semibold">Dans la file</h2>
        <QueuePauseNotice pausedUntil={pausedUntil} />
        <dl>
          <div><dt>En attente d’impression</dt><dd>{waiting}</dd></div>
          <div><dt>En impression</dt><dd>{stats.printing}</dd></div>
        </dl>
        <a className="atelier-link text-sm" href={VIEW_LINKS.queue}>Voir la file d’attente <ArrowRight size={16} aria-hidden="true" /></a>
      </aside>

      {promotions?.length > 0 && <div className="col-span-full"><PromotionNotice promotions={promotions} /></div>}

      <section className="atelier-home-steps col-span-full" aria-labelledby="process-title">
        <div className="atelier-section-head">
          <h2 id="process-title" className="atelier-display text-2xl font-semibold">De la demande au retrait</h2>
          <a className="atelier-link text-sm" href={VIEW_LINKS.mine}>Retrouver mes demandes <ArrowRight size={16} aria-hidden="true" /></a>
        </div>
        <ol>
          {steps.map(({ title, description }, index) => (
            <li key={title}>
              <span className="atelier-step-number font-mono" aria-hidden="true">{index + 1}</span>
              <h3 className="font-semibold">{title}</h3>
              <p>{description}</p>
            </li>
          ))}
        </ol>
      </section>

      {reviews.length > 0 && <HomeReviews reviews={reviews} />}
    </div>
  );
}
