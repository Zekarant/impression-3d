import { buildTerms, sellerFromEnv, sellerNotice, termsText } from '../lib/terms';

// Dans le navigateur, l'adresse du site est celle de la page ouverte.
const origin = typeof window !== 'undefined' ? window.location?.origin : '';
// Variables citées une par une : copier `import.meta.env` en entier publierait toutes
// les variables VITE_* du projet dans le JavaScript du site.
export const seller = sellerFromEnv({
  VITE_SELLER_NAME: import.meta.env.VITE_SELLER_NAME,
  VITE_SELLER_SIRET: import.meta.env.VITE_SELLER_SIRET,
  VITE_SELLER_ADDRESS: import.meta.env.VITE_SELLER_ADDRESS,
  VITE_SELLER_PHONE: import.meta.env.VITE_SELLER_PHONE,
  VITE_SELLER_EMAIL: import.meta.env.VITE_SELLER_EMAIL,
  VITE_SELLER_MEDIATOR: import.meta.env.VITE_SELLER_MEDIATOR,
  VITE_SITE_HOST: import.meta.env.VITE_SITE_HOST,
  APP_URL: origin,
});
export const termsSections = buildTerms(seller);

// Copiés dans chaque devis envoyé : le client garde les conditions de sa commande.
export const orderInfo = {
  seller: sellerNotice(seller),
  terms: termsText(termsSections),
};
