import { adminLink } from '../constants/views.js';

const alertMessages = {
  new: 'Nouvelle demande d’impression',
  quote_answered: 'Nouvelle réponse à un devis',
  feedback: 'Nouveau retour sur une impression',
  test: 'Test de notification',
};

export function detectWebhookType(url) {
  if (!url) return null;
  if (url.includes('discord.com/api/webhooks') || url.includes('discordapp.com/api/webhooks')) return 'Discord';
  if (url.includes('hooks.slack.com')) return 'Slack';
  return 'Inconnu';
}

export function buildWebhookAlert(webhookUrl, event, appUrl) {
  const adminUrl = new URL(adminLink('demandes'), appUrl);
  adminUrl.search = '';
  adminUrl.username = '';
  adminUrl.password = '';
  const message = `${alertMessages[event]}\n${adminUrl.href}`;

  const type = detectWebhookType(webhookUrl);
  if (type === 'Discord') return { content: message };
  if (type === 'Slack') return { text: message, unfurl_links: false, unfurl_media: false };
  return { content: message, text: message };
}
