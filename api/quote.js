import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { prepareOfficialQuote } from '../src/lib/official-quote.js';
import { publicQueueFields } from '../src/lib/schedule.js';
import { statusAuditEntry } from '../src/lib/status-audit.js';
import { sellerFromEnv } from '../src/lib/terms.js';

function quoteApp() {
  const prior = getApps().find(app => app.name === 'official-quotes');
  if (prior) return prior;
  const serviceAccount = JSON.parse(process.env.FIREBASE_QUOTE_SERVICE_ACCOUNT ?? 'null');
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID;
  if (!projectId || serviceAccount?.project_id !== projectId) throw new Error('quote-service-not-configured');
  return initializeApp({ projectId, credential: cert(serviceAccount) }, 'official-quotes');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method-not-allowed' });
  const token = req.headers.authorization?.match(/^Bearer ([A-Za-z0-9._-]+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: 'unauthenticated' });
  const { requestId, expected, draft } = req.body ?? {};
  if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(requestId)
    || !expected || draft === undefined) return res.status(400).json({ error: 'invalid-quote' });

  let app;
  try {
    app = quoteApp();
  } catch {
    return res.status(503).json({ error: 'quote-service-not-configured' });
  }
  let user;
  try {
    user = await getAuth(app).verifyIdToken(token);
  } catch {
    return res.status(401).json({ error: 'unauthenticated' });
  }
  // Le SDK Admin contourne App Check côté Firestore : la route le vérifie elle-même
  // dès que l'application est imposée (APPCHECK_ENFORCED=true sur Vercel).
  if (process.env.APPCHECK_ENFORCED === 'true') {
    try {
      await getAppCheck(app).verifyToken(String(req.headers['x-firebase-appcheck'] || ''));
    } catch {
      return res.status(401).json({ error: 'app-check-failed' });
    }
  }
  const admins = (process.env.VITE_ADMIN_EMAILS ?? '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
  if (user.email_verified !== true || !admins.includes(user.email?.toLowerCase())) {
    return res.status(403).json({ error: 'not-admin' });
  }

  const db = getFirestore(app);
  try {
    const result = await db.runTransaction(async transaction => {
      const ref = db.doc('requests/' + requestId);
      const [snapshot, config] = await transaction.getAll(ref, db.doc('config/public'));
      if (!snapshot.exists) throw Object.assign(new Error('request-not-found'), { code: 'request-not-found' });
      const current = snapshot.data();
      const patch = prepareOfficialQuote({
        request: current, expected, draft, pricing: config.data()?.pricing,
        seller: sellerFromEnv(process.env), now: Date.now(),
      });
      const audit = statusAuditEntry(current, patch, { uid: user.uid, email: user.email, role: 'admin' }, FieldValue.serverTimestamp());
      if (audit) {
        const auditRef = ref.collection('statusHistory').doc();
        transaction.set(auditRef, audit);
        patch.lastStatusChangeId = auditRef.id;
      }
      transaction.update(ref, patch);
      transaction.set(db.doc('publicQueue/' + requestId), publicQueueFields({ ...current, ...patch }));
      return { status: patch.status, total: patch.quote?.total ?? null };
    });
    return res.status(200).json(result);
  } catch (error) {
    if (error.code === 'request-not-found') return res.status(404).json({ error: error.code });
    if (['request-changed', 'quote-price-changed'].includes(error.code)) return res.status(409).json({ error: error.code });
    if (['invalid-quote', 'invalid-quantity'].includes(error.code)) return res.status(422).json({ error: error.code });
    console.error('Échec de l’enregistrement du devis', error.code);
    return res.status(500).json({ error: 'quote-write-failed' });
  }
}
