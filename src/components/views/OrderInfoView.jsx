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
          <p>Colin s’occupe des impressions. La demande initiale sert à préparer un devis. Si un prix est proposé, tu retrouves le montant total et le détail du devis dans « Mes demandes » avant de décider.</p>
          <p>Le paiement est dû lors de la remise en main propre. Tu peux consulter la date annoncée sur le devis et convenir du lieu et du créneau de retrait avec Colin.</p>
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
