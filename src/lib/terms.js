// Identité du vendeur et conditions de vente.
//
// Deux cas, selon la configuration :
//   - sans SIRET : ventes occasionnelles entre particuliers (pas de facture, pas de
//     Code de la consommation) ;
//   - avec SIRET : micro-entreprise. Les factures sont numérotées et les garanties
//     légales du consommateur s'appliquent.
// Les textes sont figés dans chaque devis envoyé (`quote.order`) : le client garde
// les conditions en vigueur au moment de sa commande.

import { LEGAL_GUARANTEE, LEGAL_GUARANTEE_TITLE } from '../constants/legal-guarantee.js';

const clean = value => String(value ?? '').trim().replace(/\r\n/g, '\n');

export const DEFAULT_SITE_HOST = 'Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis (vercel.com)';
// Référence admise jusqu'au 30 juin 2028 (BOFiP, BOI-RES-TVA-000253). Elle doit devenir
// l'article L. 233-3 du CIBS : à changer quand le libellé officiel sera publié.
export const VAT_NOTICE = 'TVA non applicable, art. 293 B du CGI';
export const QUOTE_VALIDITY_DAYS = 30;

// Fin de validité d'un devis envoyé à `quotedAt` (ms), ou null.
export const quoteValidUntil = quotedAt =>
  Number.isFinite(quotedAt) && quotedAt > 0 ? quotedAt + QUOTE_VALIDITY_DAYS * 86_400_000 : null;

// Même limite que quoteStillValid() dans firestore.rules.
export function isQuoteExpired(request, now) {
  const until = quoteValidUntil(request.quotedAt);
  return request.status === 'quoted' && until !== null && now > until;
}

// Adresse publique du site : APP_URL ou domaine Vercel côté serveur, origine de la page côté navigateur.
export function siteUrlFromEnv(env) {
  const url = clean(env.APP_URL)
    || (clean(env.VERCEL_PROJECT_PRODUCTION_URL) && `https://${clean(env.VERCEL_PROJECT_PRODUCTION_URL)}`);
  return /^https?:\/\/[^\s/]+/i.test(url) ? url.replace(/\/+$/, '') : '';
}

export function sellerFromEnv(env = {}) {
  const siret = clean(env.VITE_SELLER_SIRET).replace(/\s+/g, '');
  return {
    name: clean(env.VITE_SELLER_NAME),
    siret,
    address: clean(env.VITE_SELLER_ADDRESS),
    phone: clean(env.VITE_SELLER_PHONE),
    email: clean(env.VITE_SELLER_EMAIL),
    mediator: clean(env.VITE_SELLER_MEDIATOR),
    host: clean(env.VITE_SITE_HOST) || DEFAULT_SITE_HOST,
    siteUrl: siteUrlFromEnv(env),
    professional: siret.length > 0,
  };
}

// Lignes d'identité, reprises sur la page de commande, le devis et la facture.
export function sellerLines(seller) {
  if (!seller.name && !seller.professional) return seller.email ? [`Contact : ${seller.email}`] : [];
  if (seller.professional) {
    return [
      `${seller.name || 'Vendeur'} EI (entrepreneur individuel, micro-entreprise)`,
      `SIRET : ${seller.siret}`,
      seller.address && `Adresse : ${seller.address}`,
      seller.phone && `Téléphone : ${seller.phone}`,
      seller.email && `Contact : ${seller.email}`,
      VAT_NOTICE,
    ].filter(Boolean);
  }
  return [
    `${seller.name}, particulier : ventes occasionnelles, sans activité professionnelle déclarée`,
    seller.email && `Contact : ${seller.email}`,
  ].filter(Boolean);
}

export function sellerNotice(seller) {
  return sellerLines(seller).join('\n');
}

// Conditions de vente, en sections { title, paragraphs, boxed }.
export function buildTerms(seller) {
  const pro = seller.professional;
  const contact = seller.email ? ` ou à ${seller.email}` : '';
  return [
    {
      title: 'Ce que je propose',
      paragraphs: [
        'J’imprime en 3D, à la demande, des pièces à partir d’un modèle que tu me fournis (fichier ou lien) ou que je cherche pour toi. Chaque pièce est fabriquée spécialement pour ta demande.',
        'Je remets les pièces en main propre. Je n’expédie pas.',
      ],
    },
    {
      title: 'Devis et commande',
      paragraphs: [
        'Tu fais ta demande sur le site. Je vérifie que le modèle est imprimable et que j’ai le droit de l’imprimer pour toi, puis je t’envoie un devis dans « Mes demandes » : prix total, matériau et date à laquelle la pièce sera prête au plus tard.',
        `La commande est ferme quand tu acceptes le devis. Un devis non accepté sous ${QUOTE_VALIDITY_DAYS} jours n’est plus valable. Je peux refuser une demande, en particulier pour une raison technique ou de droits.`,
        pro
          ? `Le prix suit la grille publique (filament utilisé et temps machine) et peut inclure un ajustement indiqué sur le devis. Les prix sont nets : ${VAT_NOTICE}.`
          : 'Le prix suit la grille publique (filament utilisé et temps machine) et peut inclure un ajustement indiqué sur le devis. Il s’agit d’une vente entre particuliers, sans TVA.',
      ],
    },
    {
      title: 'Droits sur les modèles 3D',
      paragraphs: [
        'Un modèle 3D est une œuvre protégée : son auteur décide de ce qu’on a le droit d’en faire. Avant chaque devis, je vérifie la licence du modèle. Ton accord ne suffit pas : c’est l’accord du titulaire des droits qui compte.',
        'Je n’imprime pas, même à prix coûtant :',
        '• les modèles dont la licence interdit l’usage commercial (mentions « NC », « non commercial », « usage personnel », « Standard Digital File License »…), sauf si une licence commerciale a été obtenue auprès de l’auteur ;',
        '• les personnages, logos, marques ou éléments d’œuvres protégées (films, séries, jeux vidéo, mangas, groupes de musique, clubs…) sans l’autorisation de leur titulaire ;',
        '• les armes, pièces d’armes et objets illicites ou dangereux.',
        'Quand c’est possible, je te propose une alternative : un modèle sous licence libre, une création générique ou une pièce « compatible avec » un produit, sans son logo.',
        'Si tu me fournis ton propre fichier, tu confirmes en être l’auteur ou avoir le droit de le faire imprimer et vendre. Si un titulaire de droits me réclame quelque chose à cause d’un fichier que tu m’as fourni en connaissance de cause, je pourrai me retourner contre toi.',
        'Quand la licence demande de citer l’auteur (par exemple CC BY), je le cite sur le devis et sur la facture ou le reçu.',
      ],
    },
    {
      title: 'Fabrication et usage des pièces',
      paragraphs: [
        'L’impression 3D par dépôt de filament laisse des traces de couches et de petites imperfections. Les dimensions peuvent varier de quelques dixièmes de millimètre et les couleurs peuvent être un peu différentes de l’écran. Ce ne sont pas des défauts.',
        'Le PLA se déforme à partir d’environ 55 °C (voiture au soleil, lave-vaisselle). Le PETG résiste un peu mieux.',
        'Sauf accord écrit sur le devis, les pièces ne sont pas prévues pour le contact alimentaire, un usage médical, la sécurité des personnes, ni pour les enfants de moins de 3 ans (petites pièces).',
      ],
    },
    {
      title: 'Délai, retrait et paiement',
      paragraphs: [
        'La date indiquée sur le devis est la date à laquelle la pièce sera prête au plus tard. Si je ne peux pas la tenir, je te préviens et tu peux annuler sans frais.',
        'On convient ensemble du lieu et de l’heure de la remise. Tu paies au moment où je te remets la pièce : espèces, virement ou autre moyen convenu. Je ne demande pas d’acompte.',
        pro ? 'Je te fournis une facture, téléchargeable dans « Mes demandes ».' : 'Je te fournis un reçu, téléchargeable dans « Mes demandes ».',
        'Vérifie la pièce quand je te la remets : c’est le plus simple pour régler tout de suite un éventuel souci.',
      ],
    },
    {
      title: 'Annulation et modification',
      paragraphs: [
        'Avant le début de l’impression, tu peux annuler ou modifier ta demande gratuitement depuis « Mes demandes ». Si la modification change le prix, je t’envoie un nouveau devis.',
        'Une fois l’impression commencée, l’annulation n’est plus gratuite : les pièces déjà imprimées restent dues, sauf si l’annulation vient de moi.',
      ],
    },
    {
      title: 'Droit de rétractation',
      paragraphs: [pro
        ? 'Les pièces sont fabriquées selon ta demande et personnalisées : le droit de rétractation de 14 jours ne s’applique pas (article L221-28, 3° du Code de la consommation). Tu restes libre d’annuler gratuitement avant le début de l’impression.'
        : 'Entre particuliers, le droit de rétractation du Code de la consommation ne s’applique pas. Tu restes libre d’annuler gratuitement avant le début de l’impression.'],
    },
    {
      title: 'Garanties',
      paragraphs: pro ? [
        'Tu bénéficies de la garantie légale de conformité pendant 2 ans à compter de la remise (articles L217-3 et suivants du Code de la consommation). Si la pièce ne correspond pas au devis ou présente un défaut, je la réimprime ou, si ce n’est pas possible, je te rembourse. Tu n’as pas à prouver que le défaut existait à la remise.',
        'Tu bénéficies aussi de la garantie des vices cachés (articles 1641 et suivants du Code civil). L’encadré ci-dessous détaille tous tes droits.',
        'Ces garanties ne couvrent pas l’usure normale, une mauvaise utilisation ou les limites décrites dans « Fabrication et usage des pièces ».',
      ] : [
        'Tu bénéficies de la garantie des vices cachés (articles 1641 et suivants du Code civil). En plus, si la pièce présente un défaut d’impression, je la réimprime gratuitement.',
        'Cela ne couvre pas l’usure normale, une mauvaise utilisation ou les limites décrites dans « Fabrication et usage des pièces ».',
      ],
    },
    ...(pro ? [{ title: LEGAL_GUARANTEE_TITLE, paragraphs: LEGAL_GUARANTEE, boxed: true }] : []),
    {
      title: 'Réclamations',
      paragraphs: [
        `En cas de problème, écris-moi dans la discussion de ta demande${contact}. On cherche ensemble une solution à l’amiable.`,
        pro && seller.mediator && `Si on ne trouve pas d’accord, tu peux saisir gratuitement le médiateur de la consommation : ${seller.mediator}.`,
      ].filter(Boolean),
    },
    {
      title: 'Données personnelles et droit applicable',
      paragraphs: [
        seller.siteUrl
          ? `L’utilisation de tes données est décrite dans la page Confidentialité : ${seller.siteUrl}/#confidentialite`
          : 'L’utilisation de tes données est décrite dans la page Confidentialité.',
        'Ces conditions sont soumises au droit français. Chaque devis garde une copie des conditions en vigueur quand il est envoyé : ce sont celles qui s’appliquent à ta commande.',
      ],
    },
  ];
}

// Version texte, figée dans le devis et reprise dans le PDF.
export function termsText(sections) {
  return sections.map(({ title, paragraphs }) => [title.toUpperCase(), ...paragraphs].join('\n')).join('\n\n');
}

// Mentions légales du site (éditeur et hébergeur).
export function legalNotice(seller) {
  return [
    ...(sellerLines(seller).length ? ['Éditeur du site :', ...sellerLines(seller)] : []),
    `Hébergeur : ${seller.host}`,
    'Les données de l’application sont stockées par Google Firebase (voir la page Confidentialité).',
  ];
}
