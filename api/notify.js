// Route serveur Vercel : notifications qui exigent un secret (webhook, clé e-mail).
//
// Le client envoie seulement un événement + l'id de la demande + son jeton
// Firebase. Le contenu des messages vient TOUJOURS de Firestore, jamais du
// client : impossible d'envoyer un texte arbitraire.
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
//   WEBHOOK_URL                      (événements new, quote_answered)
//   GMAIL_USER, GMAIL_APP_PASSWORD   (événement quote_sent) ; APP_URL optionnel
//   VITE_ADMIN_EMAILS                (déjà présente : qui est propriétaire)
//   VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID

import nodemailer from 'nodemailer';
import { buildFeedbackPayload, buildPayload, buildQuoteAnswerPayload } from '../src/lib/webhook-payload.js';
import {
  buildPickedUpEmail, buildPrintingEmail, buildQuoteEmail, buildReadyEmail, buildRejectedEmail,
} from '../src/lib/mail-payload.js';
import { sendRequestPush } from '../src/lib/send-push.js';

const MAX_AGE_MS = 10 * 60 * 1000;

// Événements envoyés au demandeur par le propriétaire : statut exigé et e-mail.
const REQUESTER_EVENTS = {
  quote_sent: { status: 'quoted', mail: buildQuoteEmail, error: 'not_quoted' },
  printing: { status: 'printing', mail: buildPrintingEmail, error: 'not_printing' },
  ready: { status: 'completed', mail: buildReadyEmail, error: 'not_completed' },
  rejected: { status: 'rejected', mail: buildRejectedEmail, error: 'not_rejected' },
  picked_up: { status: 'picked_up', mail: buildPickedUpEmail, error: 'not_picked_up' },
};
const EVENTS = ['new', 'quote_answered', 'feedback', ...Object.keys(REQUESTER_EVENTS)];

// Anti-rejeu au mieux (mémoire de l'instance) : une réponse = une alerte.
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

async function sendWebhook(webhookUrl, payload) {
  try {
    const hook = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return hook.ok;
  } catch {
    return false;
  }
}

async function sendEmail(request, event, req) {
  const appUrl = process.env.APP_URL || `https://${req.headers['x-forwarded-host'] || req.headers.host || ''}`;
  const mail = REQUESTER_EVENTS[event].mail(request, appUrl);
  try {
    const transport = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    });
    await transport.sendMail({ from: '"Impression 3D" <' + process.env.GMAIL_USER + '>', to: request.ownerEmail, ...mail });
    return true;
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  const event = req.body?.event ?? 'new';
  if (!EVENTS.includes(event)) return res.status(400).json({ error: 'bad_request' });

  const webhookUrl = process.env.WEBHOOK_URL;
  const apiKey = process.env.VITE_FIREBASE_API_KEY;
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID;
  const mailConfigured = Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
  const vapidDetails = {
    subject: process.env.WEB_PUSH_SUBJECT,
    publicKey: process.env.VITE_WEB_PUSH_PUBLIC_KEY,
    privateKey: process.env.WEB_PUSH_PRIVATE_KEY,
  };
  const pushConfigured = Boolean(vapidDetails.subject && vapidDetails.publicKey && vapidDetails.privateKey);
  if (event in REQUESTER_EVENTS) {
    if (!mailConfigured && !pushConfigured) {
      return res.status(503).json({ error: 'mail_not_configured' });
    }
  } else if (!webhookUrl) {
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
  const docRes = await fetch(
    `${documentsUrl}/requests/${encodeURIComponent(requestId)}`,
    { headers: { Authorization: `Bearer ${idToken}` } },
  );
  if (docRes.status === 403) return res.status(403).json({ error: 'request_forbidden' });
  if (docRes.status === 404) return res.status(404).json({ error: 'request_not_found' });
  if (!docRes.ok) return res.status(502).json({ error: 'firestore_error' });
  const request = decodeFields((await docRes.json()).fields || {});

  // 3. Règles propres à chaque événement, puis envoi.
  if (event === 'new') {
    if (request.ownerUid !== uid) return res.status(403).json({ error: 'not_owner' });
    if (request.status !== 'pending') return res.status(409).json({ error: 'not_pending' });
    if (Date.now() - (request.createdAt || 0) > MAX_AGE_MS) {
      return res.status(409).json({ error: 'too_old' });
    }
    const ok = await sendWebhook(webhookUrl, buildPayload(webhookUrl, request));
    return ok ? res.status(200).json({ ok: true }) : res.status(502).json({ error: 'webhook_failed' });
  }

  if (event === 'feedback') {
    if (request.ownerUid !== uid) return res.status(403).json({ error: 'not_owner' });
    if (request.status !== 'picked_up') return res.status(409).json({ error: 'not_picked_up' });
    const feedbackRes = await fetch(
      `${documentsUrl}/requests/${encodeURIComponent(requestId)}/feedback/print`,
      { headers: { Authorization: `Bearer ${idToken}` } },
    );
    if (feedbackRes.status === 404) return res.status(404).json({ error: 'feedback_not_found' });
    if (!feedbackRes.ok) return res.status(502).json({ error: 'firestore_error' });
    const feedback = decodeFields((await feedbackRes.json()).fields || {});
    if (!Number.isInteger(feedback.rating) || feedback.rating < 1 || feedback.rating > 5) {
      return res.status(409).json({ error: 'invalid_feedback' });
    }
    if (!(Date.now() - (feedback.updatedAt || 0) <= MAX_AGE_MS)) return res.status(409).json({ error: 'too_old' });
    const key = `feedback:${requestId}:${feedback.updatedAt}`;
    if (answered.has(key)) return res.status(409).json({ error: 'already_sent' });
    answered.add(key);
    const ok = await sendWebhook(webhookUrl, buildFeedbackPayload(webhookUrl, request, feedback));
    if (!ok) { answered.delete(key); return res.status(502).json({ error: 'webhook_failed' }); }
    return res.status(200).json({ ok: true });
  }

  const hasQuote = request.estimate?.source === 'quote' && request.estimate?.total > 0;

  if (event === 'quote_answered') {
    if (request.ownerUid !== uid) return res.status(403).json({ error: 'not_owner' });
    if (!hasQuote || !['accepted', 'cancelled'].includes(request.status)) {
      return res.status(409).json({ error: 'no_answer' });
    }
    const key = `${requestId}:${request.quotedAt ?? 0}:${request.status}`;
    if (answered.has(key)) return res.status(409).json({ error: 'already_sent' });
    answered.add(key);
    const ok = await sendWebhook(webhookUrl, buildQuoteAnswerPayload(webhookUrl, request));
    if (!ok) { answered.delete(key); return res.status(502).json({ error: 'webhook_failed' }); }
    return res.status(200).json({ ok: true });
  }

  // Notifications au demandeur : seul le propriétaire peut les déclencher,
  // et seulement quand la demande est dans le statut correspondant.
  const isAdmin = caller.emailVerified === true && adminEmails().includes(String(caller.email || '').toLowerCase());
  if (!isAdmin) return res.status(403).json({ error: 'not_admin' });
  const expected = REQUESTER_EVENTS[event];
  if (request.status !== expected.status || (event === 'quote_sent' && !hasQuote)) {
    return res.status(409).json({ error: expected.error });
  }
  const canMail = mailConfigured && request.ownerEmail;
  const canPush = pushConfigured && request.ownerUid;
  if (!canMail && !canPush) return res.status(409).json({ error: 'no_email' });

  const [mailed, pushed] = await Promise.all([
    canMail ? sendEmail(request, event, req) : null,
    canPush ? sendRequestPush({ documentsUrl, idToken, ownerUid: request.ownerUid, requestId, event, vapidDetails }) : 'none',
  ]);
  if (mailed || pushed === 'sent' || (mailed === null && pushed === 'none')) {
    return res.status(200).json({ ok: true });
  }
  return res.status(502).json({ error: mailed === false ? 'mail_failed' : 'push_failed' });
}
