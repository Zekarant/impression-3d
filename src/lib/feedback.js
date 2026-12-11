export const MAX_FEEDBACK_LENGTH = 1000;

export function buildFeedback(rating, comment) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new RangeError('Choisis une note de 1 à 5.');
  }
  const text = comment.trim();
  if (text.length > MAX_FEEDBACK_LENGTH) throw new RangeError('Le commentaire dépasse 1 000 caractères.');
  return { rating, comment: text };
}
