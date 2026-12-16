import { buildTerms, sellerFromEnv, sellerNotice, termsText } from '../lib/terms';

// Dans le navigateur, l'adresse du site est celle de la page ouverte.
const origin = typeof window !== 'undefined' ? window.location?.origin : '';
export const seller = sellerFromEnv({ ...import.meta.env, APP_URL: origin });
export const termsSections = buildTerms(seller);

// Copiés dans chaque devis envoyé : le client garde les conditions de sa commande.
export const orderInfo = {
  seller: sellerNotice(seller),
  terms: termsText(termsSections),
};
