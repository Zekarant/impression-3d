// Route serveur Vercel : notifications qui exigent un secret (webhook, clé e-mail).
//
// Le client envoie seulement un événement + l'id de la demande + son jeton
// Firebase. Firestore sert à autoriser l'envoi et à préparer les e-mails.
// Le webhook contient uniquement une alerte prédéfinie et un lien vers l'admin.
//
// Événements (champ `event`, « new » par défaut) :
//   new             le demandeur vient de créer sa demande  → webhook Discord/Slack
//   quote_sent      le propriétaire a envoyé un prix        → e-mail et push au demandeur
//   quote_answered  le demandeur a accepté/refusé le prix   → webhook au propriétaire
//   printing        le propriétaire a lancé l'impression   → e-mail et push au demandeur
//   ready           le propriétaire a terminé l'impression → e-mail et push au demandeur
//   rejected        le propriétaire a refusé la demande    → e-mail et push au demandeur
//   picked_up       la pièce a été récupérée (invitation à donner un avis) → e-mail et push
//   feedback        le demandeur a laissé un avis           → webhook au propriétaire
//
// Variables d'env côté serveur :
//   WEBHOOK_URL                      (événements new, quote_answered, feedback)
//   GMAIL_NOTIFICATIONS_ENABLED      (désactivé par défaut)
//   GMAIL_USER, GMAIL_APP_PASSWORD   (lus uniquement si l'envoi est activé)
//   APP_URL                         (optionnelle)
//   VITE_ADMIN_EMAILS                (déjà présente : qui est propriétaire)
//   VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID

import { officialQuote } from '../src/lib/quote-order.js';
import nodemailer from 'nodemailer';
import { VIEW_LINKS } from '../src/constants/views.js';
import { siteUrlFromEnv } from '../src/lib/terms.js';
import { buildWebhookAlert } from '../src/lib/webhook-payload.js';
import {
  buildPickedUpEmail, buildPrintingEmail, buildQuoteEmail, buildReadyEmail, buildRejectedEmail,
} from '../src/lib/mail-payload.js';
import { sendRequestPush } from '../src/lib/send-push.js';
import { notificationEvents, notificationVersion } from '../src/lib/notification-delivery.js';
import { recordNotificationDelivery, reserveOwnerAlert } from '../src/lib/write-notification-delivery.js';

const MAX_AGE_MS = 10 * 60 * 1000;

// Adresse du site dans les alertes et les e-mails : toujours la configuration du
// serveur, jamais l'en-tête Host de la requête (il est fourni par l'appelant).
const siteUrl = () => siteUrlFromEnv(process.env) || 'https://impression-3d.vercel.app';

// Événements envoyés au demandeur par le propriétaire : statut exigé et e-mail.
const requesterMail = {
  quote_sent: buildQuoteEmail,
  printing: buildPrintingEmail,
  ready: buildReadyEmail,
  rejected: buildRejectedEmail,
  picked_up: buildPickedUpEmail,
};
const EVENTS = ['new', 'quote_answered', 'feedback', ...Object.keys(notificationEvents)];

// Anti-rejeu de secours (mémoire de l'instance), seulement si Firestore refuse
// la réservation de l'alerte (règles pas encore déployées).
const answered = new Set();

// Décode une valeur Firestore REST ({ stringValue: ... }) en valeur JS.
function decode(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  return null;
}
const decodeFields = (fields) =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]));

const adminEmails = () =>
  (process.env.VITE_ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);

async function sendWebhook(webhookUrl, event) {
  try {
    const hook = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildWebhookAlert(webhookUrl, event, siteUrl())),
    });
    return hook.ok;
  } catch {
    return false;
  }
}

async function sendEmail(request, event, mailAuth) {
  try {
    const mail = requesterMail[event](request, `${siteUrl()}/${VIEW_LINKS.mine}`);
    const transport = nodemailer.createTransport({
      service: 'gmail',
      auth: mailAuth,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
    await transport.sendMail({ from: '"Impression 3D" <' + mailAuth.user + '>', to: request.ownerEmail, ...mail });
    return true;
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  const event = req.body?.event ?? 'new';
  if (!EVENTS.includes(event)) return res.status(400).json({ error: 'bad_request' });
  const requesterEvent = notificationEvents[event];
  const retry = req.body?.retry;
  if (retry !== undefined && (!requesterEvent || !['email', 'push'].includes(retry?.channel)
    || typeof retry.attemptId !== 'string' || !/^[\da-f-]{36}$/.test(retry.attemptId))) {
    return res.status(400).json({ error: 'bad_request' });
  }

  const webhookUrl = process.env.WEBHOOK_URL;
  const apiKey = process.env.VITE_FIREBASE_API_KEY;
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID;
  const mailAuth = process.env.GMAIL_NOTIFICATIONS_ENABLED === 'true' ? {
    user: process.env.GMAIL_USER,
    // Compatibility with the existing write-only Production secret.
    pass: process.env.GMAIL_APP_PASSWORD || process.env.GMAIL_APP_PASWWORD,
  } : null;
  const mailConfigured = Boolean(mailAuth?.user && mailAuth.pass);
  const vapidDetails = {
    subject: process.env.WEB_PUSH_SUBJECT,
    publicKey: process.env.VITE_WEB_PUSH_PUBLIC_KEY,
    privateKey: process.env.WEB_PUSH_PRIVATE_KEY,
  };
  const pushConfigured = Boolean(vapidDetails.subject && vapidDetails.publicKey && vapidDetails.privateKey);
  if (!requesterEvent && !webhookUrl) {
    return res.status(503).json({ error: 'webhook_not_configured' });
  }
  if (!apiKey || !projectId) return res.status(500).json({ error: 'firebase_not_configured' });

  const idToken = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId : '';
  if (!idToken || !/^[\w-]{1,64}$/.test(requestId)) {
    return res.status(400).json({ error: 'bad_request' });
  }

  // 1. Jeton Firebase valide ?
  const lookup = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  );
  if (!lookup.ok) return res.status(401).json({ error: 'invalid_token' });
  const caller = (await lookup.json()).users?.[0];
  const uid = caller?.localId;
  if (!uid) return res.status(401).json({ error: 'invalid_token' });

  // 2. Lire la demande avec les droits Firestore de l'appelant.
  const documentsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const requestUrl = `${documentsUrl}/requests/${encodeURIComponent(requestId)}`;
  // Jeton App Check du navigateur : transmis tel quel, Firestore le vérifie
  // quand l'application est imposée (sinon il est simplement ignoré).
  const appCheckToken = String(req.headers['x-firebase-appcheck'] || '');
  const headers = {
    Authorization: `Bearer ${idToken}`,
    ...(/^[\w.-]{1,4096}$/.test(appCheckToken) && { 'X-Firebase-AppCheck': appCheckToken }),
  };
  const docRes = await fetch(requestUrl, { headers });
  if (docRes.status === 403) return res.status(403).json({ error: 'request_forbidden' });
  if (docRes.status === 404) return res.status(404).json({ error: 'request_not_found' });
  if (!docRes.ok) return res.status(502).json({ error: 'firestore_error' });
  const request = decodeFields((await docRes.json()).fields || {});

  // Alertes au propriétaire déclenchées par le demandeur : une seule par clé,
  // réservée dans Firestore avant l'envoi (voir reserveOwnerAlert).
  const alertOwner = async (key) => {
    const reservation = await reserveOwnerAlert({ requestUrl, headers, event, key });
    if (reservation === 'duplicate') return res.status(409).json({ error: 'already_sent' });
    // Règles pas encore déployées : repli sur la mémoire de l'instance.
    const memoryKey = `${requestId}:${key}`;
    if (reservation === 'unavailable') {
      if (answered.has(memoryKey)) return res.status(409).json({ error: 'already_sent' });
      answered.add(memoryKey);
    }
    const ok = await sendWebhook(webhookUrl, event);
    if (!ok && reservation === 'unavailable') answered.delete(memoryKey);
    return ok ? res.status(200).json({ ok: true }) : res.status(502).json({ error: 'webhook_failed' });
  };

  // 3. Règles propres à chaque événement, puis envoi.
  if (event === 'new') {
    if (request.ownerUid !== uid) return res.status(403).json({ error: 'not_owner' });
    if (request.status !== 'pending') return res.status(409).json({ error: 'not_pending' });
    if (Date.now() - (request.createdAt || 0) > MAX_AGE_MS) {
      return res.status(409).json({ error: 'too_old' });
    }
    return alertOwner('new');
  }

  if (event === 'feedback') {
    if (request.ownerUid !== uid) return res.status(403).json({ error: 'not_owner' });
    if (request.status !== 'picked_up') return res.status(409).json({ error: 'not_picked_up' });
    const feedbackRes = await fetch(
      `${documentsUrl}/requests/${encodeURIComponent(requestId)}/feedback/print`,
      { headers },
    );
    if (feedbackRes.status === 404) return res.status(404).json({ error: 'feedback_not_found' });
    if (!feedbackRes.ok) return res.status(502).json({ error: 'firestore_error' });
    const feedback = decodeFields((await feedbackRes.json()).fields || {});
    if (!Number.isInteger(feedback.rating) || feedback.rating < 1 || feedback.rating > 5) {
      return res.status(409).json({ error: 'invalid_feedback' });
    }
    if (!(Date.now() - (feedback.updatedAt || 0) <= MAX_AGE_MS)) return res.status(409).json({ error: 'too_old' });
    return alertOwner(`feedback-${Math.trunc(feedback.updatedAt)}`);
  }

  const hasQuote = officialQuote(request)?.total > 0;

  if (event === 'quote_answered') {
    if (request.ownerUid !== uid) return res.status(403).json({ error: 'not_owner' });
    if (!hasQuote || !['accepted', 'cancelled'].includes(request.status)) {
      return res.status(409).json({ error: 'no_answer' });
    }
    return alertOwner(`quote_answered-${Math.trunc(Number(request.quotedAt) || 0)}-${request.status}`);
  }

  // Notifications au demandeur : seul le propriétaire peut les déclencher,
  // et seulement quand la demande est dans le statut correspondant.
  const isAdmin = caller.emailVerified === true && adminEmails().includes(String(caller.email || '').toLowerCase());
  if (!isAdmin) return res.status(403).json({ error: 'not_admin' });
  if (request.status !== requesterEvent.status || (event === 'quote_sent' && !hasQuote)) {
    return res.status(409).json({ error: retry ? 'retry_obsolete' : `not_${requesterEvent.status}` });
  }

  const channels = {
    email: async () => {
      if (!mailConfigured) return 'unconfigured';
      if (!request.ownerEmail) return 'no_recipient';
      return await sendEmail(request, event, mailAuth) ? 'sent' : 'failed';
    },
    push: async () => {
      if (!pushConfigured) return 'unconfigured';
      if (!request.ownerUid) return 'no_recipient';
      const result = await sendRequestPush({ documentsUrl, headers, ownerUid: request.ownerUid, requestId, event, vapidDetails });
      return result === 'none' ? 'no_device' : result;
    },
  };
  const version = notificationVersion(request, event);
  const results = await Promise.all((retry ? [retry.channel] : Object.keys(channels)).map(async channel => [
    channel, await recordNotificationDelivery({ requestUrl, headers, event, channel, version, retry, send: channels[channel] }),
  ]));
  const legacyState = status => ['sent', 'failed'].includes(status) ? status : 'none';
  const delivery = { email: 'none', push: 'none' };
  for (const [channel, result] of results) delivery[channel] = legacyState(result.status);
  const transportResults = results.map(([, result]) => result);
  const details = { delivery, journalError: transportResults.some(result => result.journalError) };
  if (Object.values(delivery).includes('sent')) return res.status(200).json({ ok: true, ...details });
  const error = transportResults.find(result => result.error)?.error;
  if (error) return res.status(error === 'journal_unavailable' ? 503 : 409).json({ error, ...details });
  if (delivery.email === 'failed' || delivery.push === 'failed') {
    return res.status(502).json({ error: delivery.email === 'failed' ? 'mail_failed' : 'push_failed', ...details });
  }
  if (transportResults.every(result => result.status === 'unconfigured')) {
    return res.status(503).json({ error: 'mail_not_configured', ...details });
  }
  if (transportResults.some(result => result.status === 'no_device')) {
    return retry ? res.status(409).json({ error: 'no_device', ...details }) : res.status(200).json({ ok: true, ...details });
  }
  return res.status(409).json({ error: 'no_email', ...details });
}
