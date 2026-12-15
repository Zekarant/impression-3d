import { detectWebhookType, buildWebhookAlert } from './webhook-payload.js';

export { detectWebhookType };

// Mode local : envoi avec l’URL saisie dans les paramètres de l’appareil.
export async function notifyWebhook(webhookUrl) {
  if (!webhookUrl) return;

  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildWebhookAlert(webhookUrl, 'new', window.location.href)),
    });
  } catch (e) {
    console.warn('Webhook notification failed:', e);
  }
}

// Mode cloud : l'URL du webhook reste secrète côté serveur (variable d'env
// WEBHOOK_URL sur Vercel). Le client indique seulement quelle demande vient
// d'être créée ; la route api/notify vérifie le jeton Firebase et que la
// demande appartient bien à l'appelant avant d'envoyer quoi que ce soit.
// `event` : 'new' (défaut), 'quote_sent' (e-mail du devis) ou 'quote_answered'.
export async function notifyRequestEvent(idToken, requestId, event = 'new', retry) {
  try {
    const response = await fetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ requestId, event, retry }),
    });
    const result = await response.json().catch(() => null);
    return {
      delivery: result?.delivery, error: result?.error, journalError: result?.journalError,
      ok: response.ok && result?.ok === true,
    };
  } catch (e) {
    console.warn('Notification failed:', e);
    return { ok: false };
  }
}

export const notifyNewRequest = (idToken, requestId) => notifyRequestEvent(idToken, requestId, 'new');

export async function testWebhook(url) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildWebhookAlert(url, 'test', window.location.href)),
    });
    return res.ok || res.status === 204;
  } catch {
    return false;
  }
}
