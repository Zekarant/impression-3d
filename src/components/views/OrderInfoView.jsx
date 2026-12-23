import { seller, termsSections } from '../../constants/order-info';
import { VIEW_LINKS } from '../../constants/views';
import { legalNotice, sellerLines } from '../../lib/terms';
import SectionHeader from '../ui/SectionHeader';

const heading = 'atelier-display text-xl font-semibold text-stone-900';

export default function OrderInfoView() {
  const identity = sellerLines(seller);
  return (
    <article className="mx-auto max-w-3xl">
      <SectionHeader title="Modalités de commande" />
      <div className="card space-y-6 p-5 text-sm leading-relaxed text-stone-700 sm:p-8">
        <section className="space-y-2">
          <h2 className={heading}>En bref</h2>
          <p>Moi, c’est Colin. Envoie-moi ton modèle ou dis-moi ce que tu veux imprimer. Tu retrouveras le devis et le prix total dans <a className="underline underline-offset-2" href={VIEW_LINKS.mine}>Mes demandes</a>, où tu pourras l’accepter ou le refuser.</p>
          <p>Tu paies quand je te remets ta pièce. Pour une question, utilise la discussion de ta demande.</p>
        </section>
        {identity.length > 0 && (
          <section className="space-y-2">
            <h2 className={heading}>Qui vend</h2>
            {identity.map(line => <p key={line} className="break-words">{line}</p>)}
          </section>
        )}
        <section className="space-y-5">
          <h2 className={heading}>Conditions de vente</h2>
          {termsSections.map(({ title, paragraphs, boxed }) => (
            <div key={title} className={boxed ? 'space-y-2 rounded-xl border-2 border-stone-400 p-4' : 'space-y-2'}>
              <h3 className="font-semibold text-stone-900">{title}</h3>
              {paragraphs.map(text => <p key={text} className="break-words">{text}</p>)}
            </div>
          ))}
        </section>
        <section className="space-y-2">
          <h2 className={heading}>Mentions légales</h2>
          {legalNotice(seller).map(line => <p key={line} className="break-words">{line}</p>)}
        </section>
      </div>
    </article>
  );
}
