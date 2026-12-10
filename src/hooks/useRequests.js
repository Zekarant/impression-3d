import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { storage } from '../lib/storage';
import { auth, isFirebaseEnabled } from '../firebase/config';
import { uploadRequestFile, deleteRequestFile, migrateInlineFile, copyRequestFile } from '../lib/uploads';
import { computeSchedule, publicQueueFields } from '../lib/schedule';
import { availableSpoolColors } from '../lib/spools';
import { uid } from '../lib/utils';
import { notifyWebhook, notifyNewRequest, notifyRequestEvent } from '../lib/webhook';

const EMPTY = { requests: [], publicQueue: [], spools: [], adminPin: null, webhookUrl: '', lastAdminSeen: 0, pricing: null };

// `admin` : true si l'utilisateur connecté est le propriétaire (email autorisé).
// Il conditionne les abonnements aux données réservées (bobines, config privée)
// que les règles Firestore refuseraient aux autres.
export function useRequests({ admin = false, ownerUid } = {}) {
  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);

  // Les écritures ne mettent pas `data` à jour elles-mêmes : l'abonnement
  // (onSnapshot / listeners locaux) renvoie l'état, y compris pour nos propres
  // écritures (compensation de latence de Firestore).
  useEffect(() => {
    const unsub = storage.subscribe({ admin, ownerUid }, (next) => {
      setData(next);
      setLoading(false);
    });
    return unsub;
  }, [admin, ownerUid]);

  // Migration unique : déplace vers la collection Firestore `files` (découpée en
  // chunks) les anciens fichiers encore stockés en base64 dans les demandes.
  // Réservé au propriétaire (seul à pouvoir modifier une demande). Best-effort.
  const migratedRef = useRef(false);
  useEffect(() => {
    if (!isFirebaseEnabled || !admin || migratedRef.current || loading) return;
    const legacy = data.requests.filter(r => r.file?.data && !r.file?.url);
    if (legacy.length === 0) return;
    migratedRef.current = true;
    (async () => {
      try {
        for (const r of legacy) {
          const file = await migrateInlineFile(r.file, r.ownerUid);
          await storage.updateRequest(r.id, { file });
        }
      } catch (e) {
        console.warn('Migration des fichiers base64 échouée (réessai au prochain chargement):', e);
        migratedRef.current = false;
      }
    })();
  }, [data.requests, admin, loading]);

  const addRequest = useCallback(async (req) => {
    const id = uid();
    // Si un vrai fichier est joint, on l'envoie (découpé) vers la collection
    // Firestore `files` et on ne conserve qu'un descripteur léger dans la demande.
    const file = req.file instanceof File
      ? await uploadRequestFile(req.file, req.ownerUid)
      : await copyRequestFile(req.file ?? null, req.ownerUid);
    const now = Date.now();
    // `order` fixe la position dans la file (tri côté Firestore).
    const newReq = { ...req, file, id, createdAt: now, order: now, status: 'pending', ownerNotes: '' };
    await storage.addRequest(newReq);
    if (isFirebaseEnabled) {
      // Cloud : l'URL du webhook est secrète, la route serveur api/notify s'en charge.
      auth?.currentUser?.getIdToken()
        .then((token) => notifyNewRequest(token, id))
        .catch((e) => console.warn('Webhook notification failed:', e));
    } else {
      notifyWebhook(data.webhookUrl, newReq);
    }
    return newReq;
  }, [data.webhookUrl]);

  // Notifications serveur (e-mail du devis / « à récupérer », alerte de réponse au devis).
  // Cloud uniquement ; sans effet (et sans erreur) si le serveur n'est pas configuré.
  const notifyServerEvent = useCallback((id, event) => {
    if (!isFirebaseEnabled) return;
    auth?.currentUser?.getIdToken()
      .then((token) => notifyRequestEvent(token, id, event))
      .catch((e) => console.warn('Notification failed:', e));
  }, []);

  const updateRequest = useCallback((id, patch) => {
    const next = { ...patch };
    // Au lancement d'une impression, on horodate le départ (sert à la barre
    // de progression et au planning). On ne réécrit pas si déjà présent.
    if (patch.status === 'printing') {
      const current = data.requests.find(r => r.id === id);
      if (current && !current.printStartedAt) next.printStartedAt = Date.now();
    }
    return storage.updateRequest(id, next);
  }, [data.requests]);

  // Annulation par l'auteur (règles Firestore : seulement si « pending »).
  const cancelRequest = useCallback((id) => storage.updateRequest(id, { status: 'cancelled' }), []);

  const deleteRequest = useCallback(async (id) => {
    const target = data.requests.find(r => r.id === id);
    await storage.deleteRequest(id);
    // Nettoyage des chunks Firestore du fichier associé (best-effort, après la suppression).
    if (target?.file) deleteRequestFile(target.file);
  }, [data.requests]);

  const moveRequest = useCallback((id, direction) => {
    const idx = data.requests.findIndex(r => r.id === id);
    if (idx === -1) return;
    const neighbour = data.requests[idx + direction];
    if (!neighbour) return;
    return storage.swapRequests(id, neighbour.id);
  }, [data.requests]);

  const setAdminPin = useCallback((pin) => storage.setConfig({ adminPin: pin, lastAdminSeen: Date.now() }), []);
  const markAdminSeen = useCallback(() => storage.setConfig({ lastAdminSeen: Date.now() }), []);
  const setWebhookUrl = useCallback((url) => storage.setConfig({ webhookUrl: url }), []);
  const setPricing = useCallback((pricing) => storage.setConfig({ pricing }), []);

  // ----- Gestion des bobines (stock filament) -----

  const spools = useMemo(() => data.spools || [], [data.spools]);
  const stockColors = useMemo(
    () => isFirebaseEnabled ? (data.stockColors ?? null) : availableSpoolColors(spools),
    [data.stockColors, spools],
  );

  const addSpool = useCallback((spool) => {
    const newSpool = {
      id: uid(),
      name: spool.name || 'Bobine',
      colorHex: spool.colorHex || '#9ca3af',
      material: spool.material || 'pla',
      totalGrams: Number(spool.totalGrams) || 1000,
      remainingGrams: spool.remainingGrams != null ? Number(spool.remainingGrams) : (Number(spool.totalGrams) || 1000),
    };
    return storage.addSpool(newSpool);
  }, []);

  const updateSpool = useCallback((id, patch) => storage.updateSpool(id, patch), []);
  const deleteSpool = useCallback((id) => storage.deleteSpool(id), []);

  const publicQueue = useMemo(() => isFirebaseEnabled
    ? data.publicQueue
    : data.requests.map(req => ({ id: req.id, ...publicQueueFields(req) })),
  [data.publicQueue, data.requests]);

  // Position dans la file : ne compte que les demandes validées (accepted + printing).
  // Les "pending" attendent une décision admin et n'ont pas de slot.
  const queuePositions = useMemo(() => {
    const positions = {};
    let pos = 0;
    publicQueue.forEach(r => {
      if (r.status === 'accepted' || r.status === 'printing') {
        pos += 1;
        positions[r.id] = pos;
      }
    });
    return positions;
  }, [publicQueue]);

  const stats = useMemo(() => ({
    total:     publicQueue.length,
    pending:   publicQueue.filter(r => r.status === 'pending').length,
    active:    publicQueue.filter(r => r.status === 'accepted' || r.status === 'printing').length,
    printing:  publicQueue.filter(r => r.status === 'printing').length,
    completed: publicQueue.filter(r => r.status === 'completed' || r.status === 'picked_up').length,
  }), [publicQueue]);

  const unseenCount = useMemo(
    () => data.requests.filter(r => r.createdAt > (data.lastAdminSeen || 0)).length,
    [data.requests, data.lastAdminSeen],
  );

  // Planning estimé : date de passage prévue de chaque demande validée.
  // `now` est rafraîchi chaque minute pour faire avancer les dates de passage.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  const schedule = useMemo(() => computeSchedule(publicQueue, now), [publicQueue, now]);

  return {
    data,
    publicQueue,
    loading,
    queuePositions,
    schedule,
    spools,
    stockColors,
    stats,
    unseenCount,
    addRequest,
    updateRequest,
    deleteRequest,
    cancelRequest,
    notifyServerEvent,
    moveRequest,
    addSpool,
    updateSpool,
    deleteSpool,
    setAdminPin,
    markAdminSeen,
    setWebhookUrl,
    setPricing,
  };
}
