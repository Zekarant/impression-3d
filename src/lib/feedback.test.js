import { expect, it } from 'vitest';
import { buildFeedback, buildPublicReview, MAX_FEEDBACK_LENGTH } from './feedback';

it('garde la note et normalise le commentaire facultatif', () => {
  expect(buildFeedback(5, '  Très propre.\nMerci !  ')).toEqual({ rating: 5, comment: 'Très propre.\nMerci !', shareConsent: false, photoConsent: false });
  expect(buildFeedback(1, '  ')).toEqual({ rating: 1, comment: '', shareConsent: false, photoConsent: false });
});

it('n’enregistre les consentements que s’ils sont explicitement donnés', () => {
  expect(buildFeedback(4, '', true).shareConsent).toBe(true);
  expect(buildFeedback(4, '', false, true).photoConsent).toBe(true);
  for (const value of [false, 'true', 1, undefined]) {
    expect(buildFeedback(4, '', value).shareConsent).toBe(false);
    expect(buildFeedback(4, '', true, value).photoConsent).toBe(false);
  }
});

it('refuse une note hors limites, une fraction ou un commentaire trop long', () => {
  for (const rating of [0, 6, 3.5, '4']) expect(() => buildFeedback(rating, '')).toThrow(RangeError);
  expect(() => buildFeedback(4, 'x'.repeat(MAX_FEEDBACK_LENGTH + 1))).toThrow(RangeError);
  expect(buildFeedback(4, 'x'.repeat(MAX_FEEDBACK_LENGTH)).comment).toHaveLength(MAX_FEEDBACK_LENGTH);
});

it('publie la note seule sans consentement, et le commentaire avec', () => {
  const feedback = { rating: 5, comment: 'Parfait', shareConsent: true, updatedAt: 1 };
  expect(buildPublicReview(feedback)).toEqual({ rating: 5, comment: 'Parfait' });
  expect(buildPublicReview({ ...feedback, shareConsent: false })).toEqual({ rating: 5, comment: '' });
  expect(() => buildPublicReview(null)).toThrow();
});
