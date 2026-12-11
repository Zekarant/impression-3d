import { expect, it } from 'vitest';
import { buildFeedback, buildPublicReview, MAX_FEEDBACK_LENGTH, reviewCandidates } from './feedback';

it('choisit les pièces récupérées du demandeur, les plus récentes d’abord', () => {
  const requests = [
    { id: 'old', ownerUid: 'ada', status: 'picked_up', completedAt: 10 },
    { id: 'recent', ownerUid: 'ada', status: 'picked_up', completedAt: 5, pickedUpAt: 30 },
    { id: 'mid', ownerUid: 'ada', status: 'picked_up', completedAt: 20 },
    { id: 'ready', ownerUid: 'ada', status: 'completed', completedAt: 40 },
    { id: 'bob', ownerUid: 'bob', status: 'picked_up', completedAt: 50 },
  ];
  expect(reviewCandidates(requests, 'ada')).toEqual(['recent', 'mid', 'old']);
  expect(reviewCandidates(requests, 'ada', 2)).toEqual(['recent', 'mid']);
  expect(reviewCandidates(requests, null)).toEqual([]);
});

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
