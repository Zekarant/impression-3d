import { ArrowRight, Upload } from 'lucide-react';
import { VIEW_LINKS } from '../../constants/views';
import QueuePauseNotice from '../request/QueuePauseNotice';
import PromotionNotice from '../forms/PromotionNotice';

const steps = [
  { title: 'Envoie ta demande', description: 'Ajoute un fichier ou un lien vers ton modèle. Si tu as seulement une idée, décris la pièce dont tu as besoin.' },
  { title: 'Confirme le prix', description: 'Le devis apparaît dans « Mes demandes ». Une fois accepté, ta pièce rejoint la file d’impression.' },
  { title: 'Suis ta pièce', description: 'Consulte l’avancement dans « Mes demandes » pour savoir quand ta pièce est prête à être récupérée.' },
];

export default function HomeView({ stats, pausedUntil, promotions }) {
  const waiting = stats.active - stats.printing;

  return (
    <div className="atelier-home">
      <section className="atelier-home-intro" aria-labelledby="home-title">
        <h1 id="home-title" className="atelier-display">Demander une impression 3D</h1>
        <p>Envoie ton modèle ou décris ta pièce. Je te confirmerai le prix avant de lancer l’impression.</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <a className="btn btn-primary" href={VIEW_LINKS.new}><Upload size={17} aria-hidden="true" /> Nouvelle demande</a>
          <a className="atelier-link" href={VIEW_LINKS.pricing}>Voir les tarifs</a>
        </div>
      </section>

      <aside className="atelier-home-queue" aria-labelledby="home-queue-title">
        <h2 id="home-queue-title" className="atelier-display text-2xl font-bold">Dans la file</h2>
        <QueuePauseNotice pausedUntil={pausedUntil} />
        <dl>
          <div><dt>En attente d’impression</dt><dd className="font-mono">{waiting}</dd></div>
          <div><dt>En impression</dt><dd className="font-mono">{stats.printing}</dd></div>
        </dl>
        <a className="atelier-link" href={VIEW_LINKS.queue}>Voir la file d’attente <ArrowRight size={16} aria-hidden="true" /></a>
      </aside>

      {promotions?.length > 0 && <div className="col-span-full"><PromotionNotice promotions={promotions} /></div>}

      <section className="atelier-home-steps" aria-labelledby="process-title">
        <h2 id="process-title" className="atelier-display text-2xl sm:text-3xl font-bold">De la demande au retrait</h2>
        <ol>
          {steps.map(({ title, description }, index) => (
            <li key={title}>
              <span className="atelier-step-number font-mono" aria-hidden="true">{index + 1}</span>
              <div>
                <h3 className="font-semibold">{title}</h3>
                <p>{description}</p>
              </div>
            </li>
          ))}
        </ol>
        <a className="atelier-link" href={VIEW_LINKS.mine}>Retrouver mes demandes <ArrowRight size={16} aria-hidden="true" /></a>
      </section>
    </div>
  );
}
