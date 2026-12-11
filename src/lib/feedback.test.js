import { expect, it } from 'vitest';
import { buildFeedback, MAX_FEEDBACK_LENGTH } from './feedback';

it('garde la note et normalise le commentaire facultatif', () => {
  expect(buildFeedback(5, '  Très propre.\nMerci !  ')).toEqual({ rating: 5, comment: 'Très propre.\nMerci !' });
  expect(buildFeedback(1, '  ')).toEqual({ rating: 1, comment: '' });
});

it('refuse une note hors limites, une fraction ou un commentaire trop long', () => {
  for (const rating of [0, 6, 3.5, '4']) expect(() => buildFeedback(rating, '')).toThrow(RangeError);
  expect(() => buildFeedback(4, 'x'.repeat(MAX_FEEDBACK_LENGTH + 1))).toThrow(RangeError);
  expect(buildFeedback(4, 'x'.repeat(MAX_FEEDBACK_LENGTH)).comment).toHaveLength(MAX_FEEDBACK_LENGTH);
});
