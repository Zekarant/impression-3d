import { buildTerms, sellerFromEnv, sellerNotice, termsText } from '../lib/terms';

export const seller = sellerFromEnv(import.meta.env);
export const termsSections = buildTerms(seller);

// Copiés dans chaque devis envoyé : le client garde les conditions de sa commande.
export const orderInfo = {
  seller: sellerNotice(seller),
  terms: termsText(termsSections),
};
