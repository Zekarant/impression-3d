import { deleteField, doc, getDocFromServer, getDocsFromServer, limit, query, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from '../../firebase/config';
import { isAdminEmail } from '../../constants/admin';
import { batchCompletionPatch, printedQuantityPatch } from '../batch-progress';
import { canAttachCompletionPhoto } from '../completion-photo-access';
import { assertPaymentVersion } from '../payments';
import { canIssueInvoice, INVOICE_COUNTER_DOC, nextInvoice } from '../invoices';
import { buildPrintOutcome } from '../print-outcome';
import { findPreviousPrintRecipe, updatePrintRecipe } from '../print-recipe';
import { assertQueueMoveRequest } from '../queue-order';
import { assertRequestVersion, requestEditPatch } from '../request-edits';
import { retentionDecision } from '../retention';
import { assertQueueCanStart, publicQueueFields } from '../schedule';
import { computeRefunds } from '../spools';
import { statusAuditEntry } from '../status-audit';
import { deleteRequestFile } from '../uploads';
import { uid } from '../utils';
import {
  BATCH_LIMIT, feedbackRef, messagesRef, notificationDeliveryRef, ownerAlertsRef, photoRef, printRecipeRef,
  publicQueueRef, publicReviewRef, requestRef, statusHistoryRef,
} from './firestore-refs';
import { transactStock } from './firestore-stock';
import { isFilamentRefund } from './state';

const readPrintRecipe = async id => (await getDocFromServer(printRecipeRef(id))).data();

function writeCompletionPhoto(writer, id, image) {
  const version = uid();
  writer.set(photoRef(id), { image, version });
  return { hasCompletionPhoto: true, completionPhotoVersion: version };
}

function writeCloudRequest(transaction, id, current, patch, photo) {
  let next = { ...patch, ...batchCompletionPatch(current, patch.status) };
  if (photo) {
    next = { ...next, ...writeCompletionPhoto(transaction, id, photo) };
  } else if (current.hasCompletionPhoto && patch.status && !['completed', 'picked_up'].includes(patch.status)) {
    transaction.delete(photoRef(id));
    next = { ...next, hasCompletionPhoto: false, completionPhotoVersion: null };
  }
  if (next.status && next.status !== current.status) {
    const user = auth.currentUser;
    if (!user) throw new Error('Connecte-toi pour modifier le statut.');
    const audit = doc(statusHistoryRef(id));
    const actor = {
      uid: user.uid,
      email: user.email ?? null,
      role: user.emailVerified && isAdminEmail(user.email) ? 'admin' : 'requester',
    };
    transaction.set(audit, statusAuditEntry(current, next, actor, serverTimestamp()));
    next = { ...next, lastStatusChangeId: audit.id };
    if (current.status === 'quoted' && next.status === 'accepted' && user.uid === current.ownerUid
      && !Object.hasOwn(next, 'quoteAcceptance') && Number.isFinite(current.quotedAt)) {
      next.quoteAcceptance = { quotedAt: current.quotedAt, acceptedAt: serverTimestamp() };
    }
  }
  transaction.update(requestRef(id), next);
  transaction.set(publicQueueRef(id), publicQueueFields({ ...current, ...next }));
}

function changeCloudRequest(id, apply, photo) {
  return runTransaction(db, async (transaction) => {
    const ref = requestRef(id);
    const current = (await transaction.get(ref)).data();
    if (!current) throw new Error('Demande introuvable.');
    const patch = await apply(current, transaction);
    if (!Object.keys(patch).length) return;
    writeCloudRequest(transaction, id, current, patch, photo);
  });
}

async function reportRequestConflict(id, expected, operation) {
  try {
    return await operation;
  } catch (error) {
    if (expected && error.code === 'permission-denied') {
      // Si un autre onglet a déjà validé la transition, les règles peuvent
      // refuser l’entrée devenue obsolète avant le contrôle de version.
      const current = await getDocFromServer(requestRef(id)).then(snapshot => snapshot.data(), () => null);
      if (current) assertRequestVersion(current, expected);
    }
    throw error;
  }
}

async function deleteRequestEntries(ref) {
  const page = query(ref, limit(BATCH_LIMIT));
  while (true) {
    const snapshot = await getDocsFromServer(page);
    if (snapshot.empty) return;
    const batch = writeBatch(db);
    snapshot.docs.forEach(entry => batch.delete(entry.ref));
    await batch.commit();
    if (snapshot.size < BATCH_LIMIT) return;
  }
}

const retentionAuditRef = request => request.lastStatusChangeId
  ? doc(statusHistoryRef(request.id), request.lastStatusChangeId) : null;

async function cleanupCloudRequest(id, action, checkDeadline) {
  const ref = requestRef(id);
  const request = await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) return null;
    const current = { ...snapshot.data(), id };
    if (current.retentionCleanup) {
      if (current.retentionCleanup !== action) throw new Error('Termine d’abord le nettoyage déjà commencé.');
      return current;
    }
    if (checkDeadline) {
      const auditRef = retentionAuditRef(current);
      const audit = auditRef ? (await transaction.get(auditRef)).data() : null;
      const now = Date.now();
      const decision = retentionDecision(current, audit, now);
      if (decision?.action !== action || decision.dueAt > now) {
        throw new Error('Cette demande n’est plus éligible. Actualise les échéances.');
      }
    }
    transaction.update(ref, { retentionCleanup: action });
    return current;
  });
  if (!request) return;

  // Garder le dossier et son pointeur jusqu'à la fin permet de reprendre en cas d'échec.
  const operations = [deleteRequestFile(request.file), deleteRequestEntries(messagesRef(id))];
  if (action === 'request') {
    operations.push(
      deleteRequestEntries(statusHistoryRef(id)),
      deleteRequestEntries(notificationDeliveryRef(id)),
      deleteRequestEntries(ownerAlertsRef(id)),
    );
  }
  const results = await Promise.allSettled(operations);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;

  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists() || snapshot.data().retentionCleanup !== action) return;
    transaction.delete(photoRef(id));
    if (action === 'details') {
      transaction.update(ref, {
        file: null, link: '', description: '', ownerNotes: '', lastMessage: deleteField(),
        hasCompletionPhoto: false, completionPhotoVersion: null,
        detailsPurgedAt: serverTimestamp(), retentionCleanup: deleteField(),
      });
      return;
    }
    transaction.delete(feedbackRef(id));
    transaction.delete(printRecipeRef(id));
    transaction.delete(publicQueueRef(id));
    transaction.delete(publicReviewRef(id));
    transaction.delete(ref);
  });
}

export const firestoreRequests = {
  addRequest(req) {
    const batch = writeBatch(db);
    batch.set(requestRef(req.id), req);
    batch.set(publicQueueRef(req.id), publicQueueFields(req));
    return batch.commit();
  },

  updateRequest(id, patch, expected) {
    const validate = async (current, transaction) => {
      assertRequestVersion(current, expected);
      if ('paid' in patch) assertPaymentVersion(current, expected);
      if (patch.status === 'printing' && current.status !== 'printing') {
        const config = await transaction.get(doc(db, 'config', 'public'));
        assertQueueCanStart(config.data()?.queuePausedUntil, Date.now());
      }
    };
    if (isFilamentRefund(expected, patch)) {
      return reportRequestConflict(id, expected, transactStock(async (transaction, spools) => {
        const ref = requestRef(id);
        const current = (await transaction.get(ref)).data();
        if (!current) throw new Error('Demande introuvable.');
        await validate(current, transaction);
        const refunds = computeRefunds(current.filamentUsed, [...spools.values()]);
        for (const { id, remainingGrams } of refunds) {
          spools.set(id, { ...spools.get(id), remainingGrams });
          transaction.update(doc(db, 'spools', id), { remainingGrams });
        }
        writeCloudRequest(transaction, id, current, patch);
        return { changed: refunds.length > 0 };
      }));
    }
    return reportRequestConflict(id, patch.status ? expected : null, changeCloudRequest(id, async (current, transaction) => {
      await validate(current, transaction);
      return patch;
    }));
  },

  // Numéro et contenu écrits dans la même transaction que le compteur : deux
  // paiements simultanés ne peuvent pas recevoir le même numéro.
  issueInvoice(id, seller) {
    return runTransaction(db, async transaction => {
      const ref = requestRef(id);
      const counterRef = doc(db, 'config', INVOICE_COUNTER_DOC);
      const current = (await transaction.get(ref)).data();
      const counter = (await transaction.get(counterRef)).data();
      if (!current) throw new Error('Demande introuvable.');
      if (current.invoice) return current.invoice;
      if (!canIssueInvoice(current, seller)) return null;
      const next = nextInvoice(counter, current, seller);
      transaction.set(counterRef, next.counter);
      transaction.update(ref, { invoice: next.invoice });
      return next.invoice;
    });
  },

  editRequest(expected, changes) {
    return reportRequestConflict(expected.id, expected,
      changeCloudRequest(expected.id, current => requestEditPatch(current, expected, changes)));
  },

  setPrintedQuantity(expected, quantity) {
    return runTransaction(db, async transaction => {
      const ref = requestRef(expected.id);
      const current = (await transaction.get(ref)).data();
      if (!current) throw new Error('Demande introuvable.');
      assertRequestVersion(current, expected);
      const patch = printedQuantityPatch(current, expected, quantity);
      if (Object.keys(patch).length) transaction.update(ref, patch);
    });
  },

  recordPrintOutcome(expected, rows, failed, photo) {
    const now = Date.now();
    if (!failed && rows === null) {
      return reportRequestConflict(expected.id, expected, changeCloudRequest(expected.id, current =>
        buildPrintOutcome(current, expected, null, now, new Map(), false).requestPatch,
      photo)).then(() => ({ used: [], lowSpools: [] }));
    }
    return reportRequestConflict(expected.id, expected, transactStock(async (transaction, spools) => {
      const ref = requestRef(expected.id);
      const current = (await transaction.get(ref)).data();
      if (!current) throw new Error('Demande introuvable.');
      const { patches, requestPatch, result } = buildPrintOutcome(current, expected, rows, now, spools, failed);
      for (const { id, remainingGrams } of patches) {
        spools.set(id, { ...spools.get(id), remainingGrams });
        transaction.update(doc(db, 'spools', id), { remainingGrams });
      }
      writeCloudRequest(transaction, expected.id, current, requestPatch, failed ? null : photo);
      return { changed: patches.length > 0, result };
    }));
  },

  deleteRequest(id) {
    return cleanupCloudRequest(id, 'request', false);
  },

  async loadRetentionDecision(request, now) {
    const auditRef = retentionAuditRef(request);
    const audit = auditRef ? (await getDocFromServer(auditRef)).data() : null;
    return retentionDecision(request, audit, now);
  },

  cleanupExpiredRequest(id, action) {
    if (!['details', 'request'].includes(action)) throw new Error('Action de conservation inconnue.');
    return cleanupCloudRequest(id, action, true);
  },

  async loadPrintRecipe(request) {
    const [own, previous] = await Promise.all([
      readPrintRecipe(request.id),
      findPreviousPrintRecipe(request, async id => (await getDocFromServer(requestRef(id))).data(), readPrintRecipe),
    ]);
    return { own: own ?? null, previous };
  },

  savePrintRecipe(id, draft, expectedRevision) {
    return runTransaction(db, async transaction => {
      const recipe = printRecipeRef(id);
      const [request, current] = await Promise.all([
        transaction.get(requestRef(id)), transaction.get(recipe),
      ]);
      if (!request.exists()) throw new Error('Demande introuvable.');
      const saved = updatePrintRecipe(request.data(), current.data(), draft, expectedRevision);
      transaction.set(recipe, saved);
      return saved;
    });
  },

  setCompletionPhoto(expected, image) {
    return runTransaction(db, async transaction => {
      const ref = requestRef(expected.id);
      const current = (await transaction.get(ref)).data();
      if (!canAttachCompletionPhoto(current)) throw new Error('La demande doit être prête ou récupérée.');
      assertRequestVersion(current, expected);
      if ((current.completionPhotoVersion ?? null) !== (expected.completionPhotoVersion ?? null)
        || current.completedAt !== expected.completedAt) {
        throw new Error('La demande ou sa photo a changé. Rouvre la fiche et réessaie.');
      }
      transaction.update(ref, writeCompletionPhoto(transaction, expected.id, image));
    });
  },

  swapRequests(idA, idB) {
    return runTransaction(db, async (transaction) => {
      const a = requestRef(idA);
      const b = requestRef(idB);
      const [first, second] = await Promise.all([transaction.get(a), transaction.get(b)]);
      if (!first.exists() || !second.exists()) return;
      const nextA = { ...first.data(), order: second.data().order ?? 0 };
      const nextB = { ...second.data(), order: first.data().order ?? 0 };
      transaction.update(a, { order: nextA.order });
      transaction.update(b, { order: nextB.order });
      transaction.set(publicQueueRef(idA), publicQueueFields(nextA));
      transaction.set(publicQueueRef(idB), publicQueueFields(nextB));
    });
  },

  reorderQueue({ expected, updates }) {
    return runTransaction(db, async (transaction) => {
      const snapshots = await Promise.all(expected.map(({ id }) => transaction.get(requestRef(id))));
      const current = new Map(snapshots.map((snapshot, index) => {
        const request = snapshot.data();
        assertQueueMoveRequest(request, expected[index]);
        return [snapshot.id, request];
      }));
      for (const { id, order } of updates) {
        transaction.update(requestRef(id), { order });
        transaction.set(publicQueueRef(id), publicQueueFields({ ...current.get(id), order }));
      }
    });
  },
};
