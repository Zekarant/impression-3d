// Notifie un webhook Discord/Slack/générique à chaque nouvelle demande.
//
// Pour Discord, on construit un embed riche (couleur, champs, footer,
// timestamp). Pour Slack ou un webhook inconnu, on reste sur un payload
// texte qui passe partout.
//
// Ordre de priorité pour l'URL :
//   1. URL configurée par l'admin via Paramètres → Notifications (Firestore)
//   2. Fallback `VITE_DEFAULT_WEBHOOK_URL` (variable d'env Vite)
// ⚠️ Sécurité : si tu mets l'URL en env var, elle sera incluse dans le
// bundle JS public. N'importe qui inspectant le code peut récupérer l'URL
// et l'utiliser pour spammer le canal. Préfère la configuration via l'UI
// admin si tu veux la garder secrète.

const DEFAULT_WEBHOOK_URL = import.meta.env.VITE_DEFAULT_WEBHOOK_URL || '';

// Couleur de marque (violet-600 #7c3aed) en décimal pour Discord.
const BRAND_COLOR = 0x7c3aed;

export function detectWebhookType(url) {
  if (!url) return null;
  if (url.includes('discord.com/api/webhooks') || url.includes('discordapp.com/api/webhooks')) return 'Discord';
  if (url.includes('hooks.slack.com')) return 'Slack';
  return 'Inconnu';
}

// ----- Construction des payloads -----

function buildColorLine(req) {
  const isMulti = req.colorType === 'multi' && Array.isArray(req.colors) && req.colors.length > 0;
  if (isMulti) return req.colors.map(c => c.name).join(' → ');
  return req.color?.name || 'Au choix';
}

function buildDiscordPayload(req) {
  const isMulti = req.colorType === 'multi' && Array.isArray(req.colors) && req.colors.length > 0;

  const fields = [
    { name: '👤 Demandeur', value: `${req.firstName} ${req.lastName}`, inline: true },
    { name: '📦 Quantité', value: String(req.quantity || 1), inline: true },
    { name: isMulti ? '🎨 Couleurs' : '🎨 Couleur', value: buildColorLine(req), inline: true },
  ];

  if (req.description) {
    fields.push({ name: '📝 Description', value: req.description.slice(0, 1024), inline: false });
  }
  if (req.estimate?.total !== undefined && req.estimate?.total !== null) {
    const parts = [`≈ ${req.estimate.total.toFixed(2)} €`];
    if (req.estimate.grams) parts.push(`${req.estimate.grams.toFixed(0)} g`);
    if (req.estimate.hours) parts.push(`${req.estimate.hours.toFixed(1)} h`);
    fields.push({ name: '💶 Estimation', value: parts.join(' · '), inline: false });
  }
  if (req.link) {
    fields.push({ name: '🔗 Lien', value: req.link, inline: false });
  }
  if (req.file?.name) {
    fields.push({ name: '📎 Fichier', value: req.file.name, inline: false });
  }

  return {
    username: 'Imprimante Creality K2',
    embeds: [{
      title: `🖨️ ${req.partName}${isMulti ? ' · multi-couleurs' : ''}`,
      description: 'Nouvelle demande à valider.',
      color: BRAND_COLOR,
      fields,
      footer: { text: "Ouvre l'app pour valider ou refuser cette demande." },
      timestamp: new Date(req.createdAt || Date.now()).toISOString(),
    }],
  };
}

function buildTextPayload(req) {
  const isMulti = req.colorType === 'multi' && Array.isArray(req.colors) && req.colors.length > 0;
  const lines = [
    `🖨️ *Nouvelle demande d'impression à valider*`,
    `*${req.partName}*${req.quantity > 1 ? ` (×${req.quantity})` : ''}${isMulti ? ' — MULTI-COULEURS' : ''}`,
    `👤 ${req.firstName} ${req.lastName}`,
    `🎨 ${isMulti ? 'Couleurs : ' : 'Couleur : '}${buildColorLine(req)}`,
  ];
  if (req.description) lines.push(`📝 ${req.description}`);
  if (req.link) lines.push(`🔗 ${req.link}`);
  if (req.file?.name) lines.push(`📎 ${req.file.name}`);
  if (req.estimate?.total !== undefined && req.estimate?.total !== null) {
    lines.push(`💶 ≈ ${req.estimate.total.toFixed(2)} € (${req.estimate.grams?.toFixed(0) || '?'} g)`);
  }
  const message = lines.join('\n');
  return { content: message, text: message };
}

// ----- API publique -----

export async function notifyWebhook(webhookUrl, req) {
  const url = webhookUrl || DEFAULT_WEBHOOK_URL;
  if (!url) return;

  const type = detectWebhookType(url);
  const payload = type === 'Discord' ? buildDiscordPayload(req) : buildTextPayload(req);

  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    console.warn('Webhook notification failed:', e);
  }
}

export async function testWebhook(url) {
  const type = detectWebhookType(url);
  const payload = type === 'Discord'
    ? {
        username: 'Imprimante Creality K2',
        embeds: [{
          title: '✅ Test de connexion',
          description: "Les notifications de la station d'impression sont opérationnelles.",
          color: BRAND_COLOR,
          timestamp: new Date().toISOString(),
        }],
      }
    : (() => {
        const msg = "✅ Test depuis la station d'impression Creality K2 — si tu vois ce message, les notifications sont opérationnelles.";
        return { content: msg, text: msg };
      })();

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok || res.status === 204;
  } catch {
    return false;
  }
}
