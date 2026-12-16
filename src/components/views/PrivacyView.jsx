import { VIEW_LINKS } from '../../constants/views';
import SectionHeader from '../ui/SectionHeader';

const controller = import.meta.env.VITE_PRIVACY_CONTROLLER?.trim() || 'Colin';
const contact = import.meta.env.VITE_PRIVACY_CONTACT_EMAIL?.trim();
const retention = import.meta.env.VITE_PRIVACY_RETENTION?.trim();
const transfers = import.meta.env.VITE_PRIVACY_TRANSFERS?.trim();

export default function PrivacyView() {
  return (
    <article className="mx-auto max-w-3xl">
      <SectionHeader title="Confidentialité" desc="Comment tes données sont utilisées quand tu demandes une impression 3D." />
      <div className="card space-y-6 p-5 text-sm leading-relaxed text-stone-700 sm:p-8">
        <section className="space-y-2">
          <h2 className="atelier-display text-xl font-semibold text-stone-900">Qui s’occupe de tes données ?</h2>
          <p>{controller} est responsable des données traitées pour ce service d’impression 3D.</p>
        </section>
        <section className="space-y-2">
          <h2 className="atelier-display text-xl font-semibold text-stone-900">Quelles données et pourquoi ?</h2>
          <p>Quand tu te connectes avec Google, le site utilise ton identifiant de compte, ton nom et ton adresse e-mail. Le formulaire précise les informations nécessaires pour envoyer ta demande. Le suivi peut aussi contenir tes messages, le devis, le mode de paiement et une photo de la pièce.</p>
          <p>Les informations que tu fournis, y compris le fichier ou le lien si tu en ajoutes un, servent à préparer le devis à ta demande puis, si tu l’acceptes, à réaliser l’impression et organiser la remise. Les notifications de suivi apparaissent dans l’application. Les notifications push sont facultatives et se désactivent dans « Mes demandes ».</p>
          <p>Tu peux laisser un avis après le retrait. La note est affichée sur l’accueil sans ton nom. Ton accord est demandé séparément pour publier ton commentaire ou ajouter la photo de ta pièce à la galerie.</p>
        </section>
        <section className="space-y-2">
          <h2 className="atelier-display text-xl font-semibold text-stone-900">Qui peut voir tes données ?</h2>
          <p>Le suivi détaillé, les fichiers et les échanges sont accessibles à toi et à Colin. La file publique affiche le statut, l’ordre et les délais, sans afficher ton nom ni tes fichiers.</p>
          <p>Le site utilise Vercel pour l’hébergement, Google Firebase pour la connexion et les données, Google Fonts pour les polices et le service push de ton navigateur si tu l’actives. Le canal d’alerte de Colin, sur Discord ou Slack selon la configuration, reçoit le type d’événement et un lien vers l’administration.</p>
          <p>Ton navigateur conserve la session de connexion, l’état de lecture des notifications et les réglages de notification liés à cet appareil.</p>
          {transfers && <p className="whitespace-pre-line">{transfers}</p>}
        </section>
        <section className="space-y-2">
          <h2 className="atelier-display text-xl font-semibold text-stone-900">Combien de temps ?</h2>
          <p className="whitespace-pre-line">{retention || 'Le suivi de ta demande reste accessible dans ton historique après le retrait. Tu peux demander la suppression de tes données. Certains justificatifs peuvent devoir être conservés pour respecter une obligation légale.'}</p>
        </section>
        <section className="space-y-2">
          <h2 className="atelier-display text-xl font-semibold text-stone-900">Tes droits</h2>
          <p>Tu peux demander l’accès à tes données, leur rectification, leur effacement ou la limitation de leur utilisation. Selon le cas, tu peux aussi t’y opposer, demander à récupérer tes données ou retirer ton accord à une publication.</p>
          {contact ? (
            <p>Pour exercer tes droits, écris à <a className="atelier-link break-all" href={`mailto:${contact}`}>{contact}</a>.</p>
          ) : (
            <p>Si tu as déjà une demande, tu peux écrire à Colin dans sa discussion privée depuis <a className="atelier-link" href={VIEW_LINKS.mine}>Mes demandes</a>.</p>
          )}
          <p>Tu peux aussi <a className="atelier-link" href="https://www.cnil.fr/fr/agir/saisir-la-cnil">adresser une réclamation à la CNIL</a>.</p>
        </section>
      </div>
    </article>
  );
}
