import { useEffect, useState, useCallback, useMemo } from 'react';
import { storage } from '../lib/storage';
import { uid } from '../lib/utils';
import { notifyWebhook } from '../lib/webhook';

const EMPTY = { requests: [], adminPin: null, webhookUrl: '', lastAdminSeen: 0, pricing: null };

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

  const persist = useCallback(async (next) => {
    setData(next);
    try {
      await storage.save(next);
    } catch (e) {
      console.error('Persist failed:', e);
      throw e;
    }
  }, []);

  const addRequest = useCallback(async (req) => {
    const newReq = { ...req, id: uid(), createdAt: Date.now(), status: 'pending', ownerNotes: '' };
    const next = { ...data, requests: [...data.requests, newReq] };
    await persist(next);
    notifyWebhook(data.webhookUrl, newReq);
    return newReq;
  }, [data, persist]);

  const updateRequest = useCallback((id, patch) => {
    return persist({
      ...data,
      requests: data.requests.map(r => r.id === id ? { ...r, ...patch } : r),
    });
  }, [data, persist]);

  const deleteRequest = useCallback((id) => {
    return persist({ ...data, requests: data.requests.filter(r => r.id !== id) });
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

  return {
    data,
    loading,
    queuePositions,
    stats,
    unseenCount,
    addRequest,
    updateRequest,
    deleteRequest,
    moveRequest,
    setAdminPin,
    markAdminSeen,
    setWebhookUrl,
    setPricing,
  };
}
