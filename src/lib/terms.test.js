import { expect, it } from 'vitest';
import { LEGAL_GUARANTEE, LEGAL_GUARANTEE_TITLE } from '../constants/legal-guarantee';
import { buildTerms, isQuoteExpired, quoteValidUntil, sellerFromEnv, siteUrlFromEnv, termsText } from './terms';

const DAY = 86_400_000;

it('un devis expire 30 jours après son envoi, seulement s’il attend une réponse', () => {
  const quotedAt = 100 * DAY;
  expect(quoteValidUntil(quotedAt)).toBe(130 * DAY);
  expect(isQuoteExpired({ status: 'quoted', quotedAt }, 130 * DAY)).toBe(false);
  expect(isQuoteExpired({ status: 'quoted', quotedAt }, 130 * DAY + 1)).toBe(true);
  expect(isQuoteExpired({ status: 'accepted', quotedAt }, 200 * DAY)).toBe(false);
  expect(isQuoteExpired({ status: 'quoted' }, 200 * DAY)).toBe(false);
});

it('l’encadré des garanties légales figure en entier, pour un professionnel seulement', () => {
  const pro = buildTerms(sellerFromEnv({ VITE_SELLER_SIRET: '12345678900012' }));
  expect(pro.filter(section => section.boxed)).toEqual([
    { title: LEGAL_GUARANTEE_TITLE, paragraphs: LEGAL_GUARANTEE, boxed: true },
  ]);
  for (const paragraph of LEGAL_GUARANTEE) expect(termsText(pro)).toContain(paragraph);
  expect(buildTerms(sellerFromEnv()).some(section => section.boxed)).toBe(false);
});

it('l’adresse du site vient de la configuration du serveur', () => {
  expect(siteUrlFromEnv({ APP_URL: 'https://a.example/' })).toBe('https://a.example');
  expect(siteUrlFromEnv({ VERCEL_PROJECT_PRODUCTION_URL: 'b.example' })).toBe('https://b.example');
  expect(siteUrlFromEnv({})).toBe('');
});
