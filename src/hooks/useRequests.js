import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { storage } from '../lib/storage';
import { isFirebaseEnabled } from '../firebase/config';
import { uploadRequestFile, deleteRequestFile, migrateInlineFile } from '../lib/uploads';
import { computeSchedule } from '../lib/schedule';
import { uid } from '../lib/utils';
import { notifyWebhook } from '../lib/webhook';

const EMPTY = { requests: [], spools: [], adminPin: null, webhookUrl: '', lastAdminSeen: 0, pricing: null };

export function useRequests() {
  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = storage.subscribe((next) => {
      setData(next);
      setLoading(false);
    });
    return unsub;
  }, []);

  // On sauvegarde D'ABORD, puis on met l'UI à jour seulement si l'écriture a
  // réussi. Évite d'afficher une donnée qui n'a pas pu être persistée (et qui
  // « disparaîtrait » au rechargement). En mode cloud, onSnapshot repoussera de
  // toute façon le même état.
  const persist = useCallback(async (next) => {
    try {
      await storage.save(next);
      setData(next);
    } catch (e) {
      console.error('Persist failed:', e);
      throw e;
    }
  }, []);

  // Migration unique : déplace vers la collection Firestore `files` (découpée en
  // chunks) les anciens fichiers encore stockés en base64 dans le document de la
  // file. C'est ce qui pouvait faire dépasser la limite de 1 Mio et donc faire
  // « disparaître » des demandes. Best-effort.
  const migratedRef = useRef(false);
  useEffect(() => {
    if (!isFirebaseEnabled || migratedRef.current || loading) return;
    const hasLegacy = data.requests.some(r => r.file?.data && !r.file?.url);
    if (!hasLegacy) return;
    migratedRef.current = true;
    (async () => {
      try {
        const requests = await Promise.all(
          data.requests.map(async (r) => {
            if (r.file?.data && !r.file?.url) {
              const file = await migrateInlineFile(r.file);
              return { ...r, file };
            }
            return r;
          }),
        );
        await persist({ ...data, requests });
      } catch (e) {
        console.warn('Migration des fichiers base64 échouée (réessai au prochain chargement):', e);
        migratedRef.current = false;
      }
    })();
  }, [data, loading, persist]);

  const addRequest = useCallback(async (req) => {
    const id = uid();
    // Si un vrai fichier est joint, on l'envoie (découpé) vers la collection
    // Firestore `files` et on ne conserve qu'un descripteur léger dans la file.
    let file = req.file || null;
    if (file instanceof File) {
      file = await uploadRequestFile(file);
    }
    const newReq = { ...req, file, id, createdAt: Date.now(), status: 'pending', ownerNotes: '' };
    const next = { ...data, requests: [...data.requests, newReq] };
    await persist(next);
    notifyWebhook(data.webhookUrl, newReq);
    return newReq;
  }, [data, persist]);

  const updateRequest = useCallback((id, patch) => {
    return persist({
      ...data,
      requests: data.requests.map(r => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        // Au lancement d'une impression, on horodate le départ (sert à la barre
        // de progression et au planning). On ne réécrit pas si déjà présent.
        if (patch.status === 'printing' && !next.printStartedAt) {
          next.printStartedAt = Date.now();
        }
        return next;
      }),
    });
  }, [data, persist]);

  const deleteRequest = useCallback(async (id) => {
    const target = data.requests.find(r => r.id === id);
    await persist({ ...data, requests: data.requests.filter(r => r.id !== id) });
    // Nettoyage des chunks Firestore du fichier associé (best-effort, après la persistance).
    if (target?.file) deleteRequestFile(target.file);
  }, [data, persist]);

  const moveRequest = useCallback((id, direction) => {
    const idx = data.requests.findIndex(r => r.id === id);
    if (idx === -1) return;
    const target = idx + direction;
    if (target < 0 || target >= data.requests.length) return;
    const next = [...data.requests];
    [next[idx], next[target]] = [next[target], next[idx]];
    return persist({ ...data, requests: next });
  }, [data, persist]);

  const setAdminPin = useCallback((pin) => persist({ ...data, adminPin: pin, lastAdminSeen: Date.now() }), [data, persist]);
  const markAdminSeen = useCallback(() => persist({ ...data, lastAdminSeen: Date.now() }), [data, persist]);
  const setWebhookUrl = useCallback((url) => persist({ ...data, webhookUrl: url }), [data, persist]);
  const setPricing = useCallback((pricing) => persist({ ...data, pricing }), [data, persist]);

  // ----- Gestion des bobines (stock filament) -----

  const spools = useMemo(() => data.spools || [], [data.spools]);

  const addSpool = useCallback((spool) => {
    const newSpool = {
      id: uid(),
      name: spool.name || 'Bobine',
      colorHex: spool.colorHex || '#9ca3af',
      material: spool.material || 'pla',
      totalGrams: Number(spool.totalGrams) || 1000,
      remainingGrams: spool.remainingGrams != null ? Number(spool.remainingGrams) : (Number(spool.totalGrams) || 1000),
    };
    return persist({ ...data, spools: [...(data.spools || []), newSpool] });
  }, [data, persist]);

  const updateSpool = useCallback((id, patch) => {
    return persist({
      ...data,
      spools: (data.spools || []).map(s => s.id === id ? { ...s, ...patch } : s),
    });
  }, [data, persist]);

  const deleteSpool = useCallback((id) => {
    return persist({ ...data, spools: (data.spools || []).filter(s => s.id !== id) });
  }, [data, persist]);

  // Position dans la file : ne compte que les demandes validées (accepted + printing).
  // Les "pending" attendent une décision admin et n'ont pas de slot.
  const queuePositions = useMemo(() => {
    const positions = {};
    let pos = 0;
    data.requests.forEach(r => {
      if (r.status === 'accepted' || r.status === 'printing') {
        pos += 1;
        positions[r.id] = pos;
      }
    });
    return positions;
  }, [data.requests]);

  const stats = useMemo(() => ({
    total:     data.requests.length,
    pending:   data.requests.filter(r => r.status === 'pending').length,
    active:    data.requests.filter(r => r.status === 'accepted' || r.status === 'printing').length,
    printing:  data.requests.filter(r => r.status === 'printing').length,
    completed: data.requests.filter(r => r.status === 'completed' || r.status === 'picked_up').length,
  }), [data.requests]);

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
  const schedule = useMemo(() => computeSchedule(data.requests, now), [data.requests, now]);

  return {
    data,
    loading,
    queuePositions,
    schedule,
    spools,
    stats,
    unseenCount,
    addRequest,
    updateRequest,
    deleteRequest,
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
