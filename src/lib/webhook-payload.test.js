import { expect, it } from 'vitest';
import { buildWebhookAlert, detectWebhookType } from './webhook-payload';

const discord = 'https://discord.com/api/webhooks/1/test';
const slack = 'https://hooks.slack.com/services/test';
const appUrl = 'https://impression.example.org';
const adminUrl = `${appUrl}/#admin/demandes`;

it('reconnaît Discord, son ancien domaine et Slack', () => {
  expect(detectWebhookType(discord)).toBe('Discord');
  expect(detectWebhookType('https://discordapp.com/api/webhooks/1/test')).toBe('Discord');
  expect(detectWebhookType(slack)).toBe('Slack');
  expect(detectWebhookType('https://exemple.fr/hook')).toBe('Inconnu');
  expect(detectWebhookType('')).toBeNull();
});

it('envoie une alerte texte à Discord avec un lien sans identifiants ni paramètres', () => {
  const appWithQuery = 'https://admin:secret@impression.example.org/?token=prive#info';
  expect(buildWebhookAlert(discord, 'new', appWithQuery)).toEqual({
    content: `Nouvelle demande d’impression\n${adminUrl}`,
  });
});

it('envoie une alerte texte à Slack et désactive la prévisualisation du lien', () => {
  expect(buildWebhookAlert(slack, 'feedback', appUrl)).toEqual({
    text: `Nouveau retour sur une impression\n${adminUrl}`,
    unfurl_links: false,
    unfurl_media: false,
  });
});

it('conserve les champs texte génériques pour les webhooks locaux personnalisés', () => {
  const message = `Test de notification\n${adminUrl}`;
  expect(buildWebhookAlert('https://exemple.fr/hook', 'test', appUrl)).toEqual({
    content: message,
    text: message,
  });
});
