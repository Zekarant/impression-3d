// Route serveur Vercel : envoie la notification Discord/Slack d'une nouvelle demande.
//
// Pourquoi ici : l'URL du webhook doit rester secrète (variable d'env serveur
// WEBHOOK_URL, jamais dans le bundle). Le client envoie seulement l'id de la
// demande qu'il vient de créer + son jeton Firebase ; on vérifie :
//   1. le jeton (Identity Toolkit) → uid de l'appelant
//   2. que la demande existe, appartient à cet uid, est « pending » et récente
// Le contenu du message vient donc de Firestore, jamais du client : impossible
// d'envoyer un texte arbitraire sur le canal.
//
// Variables d'env utilisées (déjà présentes sur Vercel pour le build) :
//   WEBHOOK_URL                 (à ajouter, côté serveur uniquement)
//   VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID

import { buildPayload } from '../src/lib/webhook-payload.js';

const MAX_AGE_MS = 10 * 60 * 1000;

// Décode une valeur Firestore REST ({ stringValue: ... }) en valeur JS.
function decode(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  return null;
}
const decodeFields = (fields) =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]));

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  const webhookUrl = process.env.WEBHOOK_URL;
  const apiKey = process.env.VITE_FIREBASE_API_KEY;
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID;
  if (!webhookUrl) return res.status(503).json({ error: 'webhook_not_configured' });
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
  const uid = (await lookup.json()).users?.[0]?.localId;
  if (!uid) return res.status(401).json({ error: 'invalid_token' });

  // 2. La demande (lecture publique dans les règles Firestore)
  const docRes = await fetch(
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/(default)/documents/requests/${encodeURIComponent(requestId)}`,
  );
  if (docRes.status === 404) return res.status(404).json({ error: 'request_not_found' });
  if (!docRes.ok) return res.status(502).json({ error: 'firestore_error' });
  const request = decodeFields((await docRes.json()).fields || {});

  if (request.ownerUid !== uid) return res.status(403).json({ error: 'not_owner' });
  if (request.status !== 'pending') return res.status(409).json({ error: 'not_pending' });
  if (Date.now() - (request.createdAt || 0) > MAX_AGE_MS) {
    return res.status(409).json({ error: 'too_old' });
  }

  // 3. Envoi
  try {
    const hook = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload(webhookUrl, request)),
    });
    if (!hook.ok) return res.status(502).json({ error: 'webhook_failed' });
  } catch {
    return res.status(502).json({ error: 'webhook_failed' });
  }
  return res.status(200).json({ ok: true });
}
