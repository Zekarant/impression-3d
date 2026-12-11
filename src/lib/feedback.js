export const MAX_FEEDBACK_LENGTH = 1000;
export const HOME_REVIEW_LIMIT = 4;

// `photoConsent` : l'auteur accepte que la photo de sa pièce aille dans la galerie.
export function buildFeedback(rating, comment, shareConsent = false, photoConsent = false) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new RangeError('Choisis une note de 1 à 5.');
  }
  const text = comment.trim();
  if (text.length > MAX_FEEDBACK_LENGTH) throw new RangeError('Le commentaire dépasse 1 000 caractères.');
  return { rating, comment: text, shareConsent: shareConsent === true, photoConsent: photoConsent === true };
}

// Copie publique et anonyme d'un retour : la note seule, et le commentaire
// uniquement si son auteur a accepté qu'il soit affiché.
export function buildPublicReview(feedback) {
  if (!feedback) throw new Error('Aucun retour à publier.');
  return { rating: feedback.rating, comment: feedback.shareConsent === true ? feedback.comment : '' };
}
