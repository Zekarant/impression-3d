import { describe, it, expect } from 'vitest';
import { buildQuoteEmail, buildReadyEmail, clip, escapeHtml } from './mail-payload';

const req = { firstName: 'Ada', partName: 'Engrenage', quote: { total: 5.63, grams: 45, hours: 3 }, estimate: { total: 1 } };

describe('mail-payload', () => {
  it('clip borne et nettoie les textes du demandeur', () => {
    expect(clip('a'.repeat(200), 10)).toHaveLength(10);
    expect(clip('  a \n\n b  ', 20)).toBe('a b');
    expect(clip(null, 5)).toBe('');
  });

  it('escapeHtml neutralise le HTML', () => {
    expect(escapeHtml('<script>"x"&\'')).toBe('&lt;script&gt;&quot;x&quot;&amp;&#39;');
  });

  it('e-mail du devis : prix, détails, lien', () => {
    const m = buildQuoteEmail(req, 'https://app.test');
    expect(m.subject).toBe('Ton devis pour « Engrenage » : 5,63 €');
    expect(m.text).toContain('45 g · 3.0 h');
    expect(m.html).toContain('https://app.test');
  });

  it('les champs du demandeur sont échappés et bornés dans l\'e-mail', () => {
    const m = buildQuoteEmail({ ...req, partName: `<img src=x>${'z'.repeat(500)}` }, 'https://app.test');
    expect(m.html).not.toContain('<img');
    expect(m.subject.length).toBeLessThan(160);
  });

  it('e-mail « prête » : montant dû seulement si non payé', () => {
    expect(buildReadyEmail(req, 'https://app.test').text).toContain('5,63 €');
    expect(buildReadyEmail({ ...req, paid: true }, 'https://app.test').text).not.toContain('5,63 €');
    expect(buildReadyEmail({ ...req, quote: null }, 'https://app.test').text).not.toContain('régler');
  });
});
