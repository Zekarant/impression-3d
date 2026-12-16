import { combineSpoolStock, computeRefunds } from '../spools';
import { uid } from '../utils';
import { assertQueueCanStart } from '../schedule';
import { assertQueueMoveRequest, compareQueueOrder } from '../queue-order';
import { assertRequestVersion } from '../request-edits';
import { buildPrintOutcome } from '../print-outcome';
import { assertPaymentVersion } from '../payments';
import { canIssueInvoice, nextInvoice } from '../invoices';
import { applyLocalStatusChange } from '../status-audit';
import { printedQuantityPatch } from '../batch-progress';
import { findPreviousPrintRecipe, updatePrintRecipe } from '../print-recipe';
import { DEFAULT_STATE, isFilamentRefund } from './state';

const LOCAL_KEY = 'creality_k2_queue_v1';
const normalize = (raw) => {
  const state = { ...DEFAULT_STATE, ...raw };
  delete state.webhookUrl;
  return state;
};

export const localBackend = (() => {
  const listeners = new Set();

  const read = () => {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      const state = normalize(raw ? JSON.parse(raw) : null);
      return { ...state, requests: [...state.requests].sort(compareQueueOrder) };
    } catch {
      return normalize(null);
    }
  };

  const mutate = async (fn) => {
    const next = fn(read());
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    listeners.forEach((l) => l(next));
  };

  return {
    subscribe(_opts, onChange) {
      listeners.add(onChange);
      onChange(read());
      // Synchronise les autres onglets du même navigateur.
      const handler = (e) => {
        if (e.key === LOCAL_KEY) onChange(read());
      };
      window.addEventListener('storage', handler);
      return () => {
        listeners.delete(onChange);
        window.removeEventListener('storage', handler);
      };
    },
    addRequest: (req) => mutate((s) => ({ ...s, requests: [...s.requests, req] })),
    updateRequest: (id, patch, expected) => mutate((s) => {
      const current = s.requests.find(r => r.id === id);
      if (!current) {
        if ('paid' in patch) throw new Error('Demande introuvable.');
        return s;
      }
      assertRequestVersion(current, expected);
      if ('paid' in patch) assertPaymentVersion(current, expected);
      if (patch.status === 'printing' && current.status !== 'printing') assertQueueCanStart(s.queuePausedUntil, Date.now());
      const refunds = isFilamentRefund(current, patch)
        ? new Map(computeRefunds(current.filamentUsed, s.spools).map(refund => [refund.id, refund]))
        : null;
      return {
        ...s,
        requests: s.requests.map(r => r.id === id ? applyLocalStatusChange(r, patch, uid(), Date.now()) : r),
        spools: refunds ? s.spools.map(spool => ({ ...spool, ...refunds.get(spool.id) })) : s.spools,
      };
    }),
    async issueInvoice(id, seller) {
      let issued = null;
      await mutate(s => {
        const current = s.requests.find(r => r.id === id);
        if (!current) throw new Error('Demande introuvable.');
        if (current.invoice || !canIssueInvoice(current, seller)) {
          issued = current.invoice ?? null;
          return s;
        }
        const next = nextInvoice(s.invoiceCounter, current, seller);
        issued = next.invoice;
        return {
          ...s,
          invoiceCounter: next.counter,
          requests: s.requests.map(r => r.id === id ? { ...r, invoice: next.invoice } : r),
        };
      });
      return issued;
    },
    deleteRequest: (id) => mutate((s) => {
      const printRecipes = { ...s.printRecipes };
      delete printRecipes[id];
      return { ...s, printRecipes, requests: s.requests.filter(r => r.id !== id) };
    }),
    async loadPrintRecipe(request) {
      const { requests, printRecipes } = read();
      const previous = await findPreviousPrintRecipe(request, id => requests.find(source => source.id === id), id => printRecipes[id]);
      return { own: printRecipes[request.id] ?? null, previous };
    },
    async savePrintRecipe(id, draft, expectedRevision) {
      let saved;
      await mutate(s => {
        const request = s.requests.find(entry => entry.id === id);
        if (!request) throw new Error('Demande introuvable.');
        saved = updatePrintRecipe(request, s.printRecipes[id], draft, expectedRevision);
        return { ...s, printRecipes: { ...s.printRecipes, [id]: saved } };
      });
      return saved;
    },
    setPrintedQuantity: (expected, quantity) => mutate((s) => {
      const current = s.requests.find(r => r.id === expected.id);
      if (!current) throw new Error('Demande introuvable.');
      assertRequestVersion(current, expected);
      const patch = printedQuantityPatch(current, expected, quantity);
      return { ...s, requests: s.requests.map(r => r.id === expected.id ? { ...r, ...patch } : r) };
    }),
    subscribeStatusHistory(id, onChange) {
      return this.subscribe({}, state => onChange(state.requests.find(r => r.id === id)?.statusHistory ?? []));
    },
    loadReviewSummary: async () => ({ count: 0, average: null }),
    hasLegacyBackup: async () => false,
    loadPublicReviewRatings: async () => [],
    withFeedback: async () => new Set(),
    // La galerie n'existe qu'en mode cloud (photos trop lourdes pour localStorage).
    subscribeGallery(onChange) {
      onChange([]);
      return () => {};
    },
    swapRequests: (idA, idB) => mutate((s) => {
      const requests = [...s.requests];
      const a = requests.findIndex((r) => r.id === idA);
      const b = requests.findIndex((r) => r.id === idB);
      if (a === -1 || b === -1) return s;
      [requests[a], requests[b]] = [requests[b], requests[a]];
      return { ...s, requests };
    }),
    reorderQueue: ({ expected, updates }) => mutate((s) => {
      const byId = new Map(s.requests.map(request => [request.id, request]));
      for (const entry of expected) assertQueueMoveRequest(byId.get(entry.id), entry);
      for (const { id, order } of updates) byId.set(id, { ...byId.get(id), order });
      return { ...s, requests: [...byId.values()].sort(compareQueueOrder) };
    }),
    addSpool: (spool) => mutate((s) => {
      const byId = new Map(s.spools.map(entry => [entry.id, entry]));
      const combined = combineSpoolStock(s.spools, spool);
      byId.set(combined.id, combined);
      return { ...s, spools: [...byId.values()] };
    }),
    updateSpool: (id, patch) => mutate((s) => ({
      ...s,
      spools: s.spools.map((sp) => (sp.id === id ? { ...sp, ...patch } : sp)),
    })),
    deleteSpool: (id) => mutate((s) => ({ ...s, spools: s.spools.filter((sp) => sp.id !== id) })),
    setConfig: (patch) => mutate((s) => ({ ...s, ...patch })),
    async recordPrintOutcome(expected, rows, failed) {
      let outcome;
      await mutate((s) => {
        const current = s.requests.find(r => r.id === expected.id);
        if (!current) throw new Error('Demande introuvable.');
        const stock = new Map(s.spools.map(spool => [spool.id, spool]));
        const { patches, requestPatch, result } = buildPrintOutcome(current, expected, rows, Date.now(), stock, failed);
        outcome = result;
        for (const { id, remainingGrams } of patches) stock.set(id, { ...stock.get(id), remainingGrams });
        return {
          ...s,
          spools: [...stock.values()],
          requests: s.requests.map(r => r.id === expected.id ? applyLocalStatusChange(r, requestPatch, uid(), Date.now()) : r),
        };
      });
      return outcome;
    },
  };
})();
