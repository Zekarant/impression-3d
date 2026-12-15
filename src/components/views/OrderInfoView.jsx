import { orderInfo } from '../../constants/order-info';
import { VIEW_LINKS } from '../../constants/views';
import SectionHeader from '../ui/SectionHeader';

export default function OrderInfoView() {
  return (
    <article className="mx-auto max-w-3xl">
      <SectionHeader title="Modalités de commande" />
      <div className="card space-y-6 p-5 text-sm leading-relaxed text-stone-700 sm:p-8">
        {orderInfo.seller && (
          <section className="space-y-2">
            <h2 className="atelier-display text-xl font-bold text-stone-900">Informations sur le vendeur et le site</h2>
            <p className="whitespace-pre-line break-words">{orderInfo.seller}</p>
          </section>
        )}
        <section className="space-y-2">
          <h2 className="atelier-display text-xl font-bold text-stone-900">Devis, paiement et retrait</h2>
          <p>Moi, c’est Colin. Envoie-moi ton modèle ou dis-moi ce que tu veux imprimer. Tu retrouveras le devis et le prix total dans « Mes demandes », où tu pourras l’accepter ou le refuser.</p>
          <p>Tu paies quand je te remets ta pièce. Je t’indique sur le devis quand elle sera prête, puis on se met d’accord sur le lieu et l’heure du retrait.</p>
        </section>
        <section className="space-y-2">
          <h2 className="atelier-display text-xl font-bold text-stone-900">Modifier ou annuler une demande</h2>
          <p>Avant le début de l’impression, tu peux annuler ta demande ou demander une modification depuis <a className="underline underline-offset-2" href={VIEW_LINKS.mine}>Mes demandes</a>. Si la modification change le devis, un nouveau devis t’est proposé. Pour une question après le début de l’impression, utilise la discussion de ta demande.</p>
        </section>
        {orderInfo.terms && (
          <section className="space-y-2">
            <h2 className="atelier-display text-xl font-bold text-stone-900">Conditions de vente</h2>
            <p className="whitespace-pre-line break-words">{orderInfo.terms}</p>
          </section>
        )}
      </div>
    </article>
  );
}
