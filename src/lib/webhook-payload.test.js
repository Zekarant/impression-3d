import { describe, it, expect } from 'vitest';
import { detectWebhookType, buildPayload, buildFeedbackPayload } from './webhook-payload';

const REQ = {
  firstName: 'Ada', lastName: 'Lovelace', partName: 'Engrenage', quantity: 2,
  colorType: 'mono', color: { name: 'Noir' }, description: 'Pour une horloge',
  estimate: { total: 4.5, grams: 30, hours: 2 }, createdAt: 1_700_000_000_000,
};
const DISCORD = 'https://discord.com/api/webhooks/1/abc';
const SLACK = 'https://hooks.slack.com/services/T/B/x';

describe('detectWebhookType', () => {
  it('reconnaît Discord, Slack, inconnu et vide', () => {
    expect(detectWebhookType(DISCORD)).toBe('Discord');
    expect(detectWebhookType('https://discordapp.com/api/webhooks/1/a')).toBe('Discord');
    expect(detectWebhookType(SLACK)).toBe('Slack');
    expect(detectWebhookType('https://exemple.fr/hook')).toBe('Inconnu');
    expect(detectWebhookType('')).toBeNull();
  });
});

describe('buildPayload', () => {
  it('Discord : embed avec le nom de la pièce et le demandeur', () => {
    const p = buildPayload(DISCORD, REQ);
    expect(p.embeds[0].title).toContain('Engrenage');
    const fields = p.embeds[0].fields.map((f) => f.value);
    expect(fields).toContain('Ada Lovelace');
    expect(fields).toContain('Noir');
    expect(fields.some((v) => v.includes('4.50'))).toBe(true);
  });

  it('multi-couleurs : liste les couleurs dans l\'ordre', () => {
    const p = buildPayload(DISCORD, {
      ...REQ, colorType: 'multi', colors: [{ name: 'Noir' }, { name: 'Rouge' }],
    });
    expect(p.embeds[0].fields.map((f) => f.value)).toContain('Noir → Rouge');
    expect(p.embeds[0].title).toContain('multi-couleurs');
  });

  it('coupe les descriptions trop longues pour Discord (1024 caractères)', () => {
    const p = buildPayload(DISCORD, { ...REQ, description: 'x'.repeat(5000) });
    const d = p.embeds[0].fields.find((f) => f.name.includes('Description'));
    expect(d.value.length).toBe(1024);
  });

  it('Slack / inconnu : payload texte', () => {
    for (const url of [SLACK, 'https://exemple.fr/hook']) {
      const p = buildPayload(url, REQ);
      expect(p.content).toBe(p.text);
      expect(p.content).toContain('Engrenage');
      expect(p.content).toContain('Ada Lovelace');
    }
  });

  it('tolère une demande minimale (sans estimation ni couleur)', () => {
    const p = buildPayload(DISCORD, { firstName: 'A', lastName: 'B', partName: 'P' });
    expect(p.embeds[0].title).toContain('P');
  });
});
describe('buildFeedbackPayload', () => {
  it('résume la note, le commentaire et son affichage public (Discord)', () => {
    const embed = buildFeedbackPayload(DISCORD, REQ, { rating: 5, comment: 'Parfait', shareConsent: true }).embeds[0];
    expect(embed.title).toContain('5/5');
    expect(embed.description).toContain('Engrenage');
    expect(embed.fields.map(f => f.value)).toEqual(['Parfait', 'Note et commentaire affichés sur l’accueil.']);
  });

  it('reste en texte pour Slack et omet un commentaire vide', () => {
    const { text } = buildFeedbackPayload(SLACK, REQ, { rating: 2, comment: '', shareConsent: false });
    expect(text).toContain('2/5');
    expect(text).toContain('★★☆☆☆');
    expect(text).toContain('Note seule');
    expect(text).not.toContain('💬');
  });
});
