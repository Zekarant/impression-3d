// Construction des payloads Discord / Slack. Module pur (aucune variable d'env,
// aucun accès navigateur) : partagé entre le client et la route serveur api/notify.

// Couleur de marque (violet-600 #7c3aed) en décimal pour Discord.
export const BRAND_COLOR = 0x7c3aed;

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

export function buildDiscordPayload(req) {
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

export function buildTextPayload(req) {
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


// Réponse du demandeur au prix proposé (status : « accepted » ou « cancelled »).
export function buildQuoteAnswerPayload(url, req) {
  const accepted = req.status === 'accepted';
  const price = `${Number(req.estimate?.total ?? 0).toFixed(2).replace('.', ',')} €`;
  const who = `${req.firstName} ${req.lastName}`;
  const title = accepted ? '✅ Prix accepté' : '❌ Prix refusé';
  const line = accepted
    ? `${who} a accepté ${price} pour « ${req.partName} » : la demande est en file.`
    : `${who} a refusé ${price} pour « ${req.partName} » : la demande est annulée.`;
  if (detectWebhookType(url) === 'Discord') {
    return {
      username: 'Imprimante Creality K2',
      embeds: [{
        title,
        description: line,
        color: accepted ? 0x10b981 : 0xf43f5e,
        timestamp: new Date().toISOString(),
      }],
    };
  }
  const message = `${title}\n${line}`;
  return { content: message, text: message };
}

// Nouveau retour du demandeur après le retrait (privé : envoyé au propriétaire).
export function buildFeedbackPayload(url, req, feedback) {
  const stars = '★'.repeat(feedback.rating) + '☆'.repeat(5 - feedback.rating);
  const title = `⭐ Nouvel avis · ${feedback.rating}/5`;
  const line = `${req.firstName} ${req.lastName} a noté « ${req.partName} » : ${stars}`;
  const consent = feedback.shareConsent
    ? 'Note et commentaire affichés sur l’accueil.'
    : 'Note seule affichée sur l’accueil (commentaire privé).';
  const comment = feedback.comment ? feedback.comment.slice(0, 1024) : '';
  if (detectWebhookType(url) === 'Discord') {
    return {
      username: 'Imprimante Creality K2',
      embeds: [{
        title,
        description: line,
        color: feedback.rating >= 4 ? 0x10b981 : feedback.rating === 3 ? 0xf59e0b : 0xf43f5e,
        fields: [
          ...(comment ? [{ name: '💬 Commentaire', value: comment, inline: false }] : []),
          { name: '🏠 Accueil', value: consent, inline: false },
        ],
        timestamp: new Date().toISOString(),
      }],
    };
  }
  const message = [title, line, comment && `💬 ${comment}`, `🏠 ${consent}`].filter(Boolean).join('\n');
  return { content: message, text: message };
}

export function buildPayload(url, req) {
  return detectWebhookType(url) === 'Discord' ? buildDiscordPayload(req) : buildTextPayload(req);
}

