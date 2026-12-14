import { collection, deleteDoc, doc, getDoc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { publicQueueFields } from '../schedule';
import { BATCH_LIMIT, publicQueueRef, requestRef } from './firestore-refs';

// Migration unique, exécutée par le propriétaire : copie l'ancien document
// `queue/main` vers les nouvelles collections. L'ancien document n'est ni
// modifié ni supprimé (sauvegarde). Idempotente grâce au marqueur
// `config/migration`.
async function migrateLegacyQueue() {
  const markerRef = doc(db, 'config', 'migration');
  if ((await getDoc(markerRef)).exists()) return;

  const legacySnap = await getDoc(doc(db, 'queue', 'main'));
  const legacy = legacySnap.exists() ? legacySnap.data() : null;

  const ops = [];
  if (legacy) {
    (legacy.requests || []).forEach((r, i) => {
      ops.push([doc(db, 'requests', r.id), { ...r, order: i }]);
    });
    (legacy.spools || []).forEach((s) => ops.push([doc(db, 'spools', s.id), s]));
    ops.push([doc(db, 'config', 'public'), { pricing: legacy.pricing || null }]);
    ops.push([doc(db, 'config', 'private'), {
      webhookUrl: legacy.webhookUrl || '',
      lastAdminSeen: legacy.lastAdminSeen || 0,
    }]);
  }

  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    ops.slice(i, i + BATCH_LIMIT).forEach(([ref, data]) => {
      if (ref.path === 'config/public') batch.set(ref, data, { mergeFields: ['pricing'] });
      else batch.set(ref, data);
    });
    await batch.commit();
  }

  await setDoc(markerRef, {
    migratedAt: serverTimestamp(),
    requests: legacy?.requests?.length || 0,
    spools: legacy?.spools?.length || 0,
  });
}

let migration;
export function ensureLegacyMigration() {
  migration ??= migrateLegacyQueue().catch((error) => {
    migration = undefined;
    throw error;
  });
  return migration;
}

// Migration idempotente et reprenable des demandes et pièces jointes historiques.
// Chaque transaction relit la demande pour ne pas republier un état dépassé.
export async function migratePublicQueue() {
  await ensureLegacyMigration();
  const marker = doc(db, 'config', 'publicQueueMigration');
  if ((await getDocFromServer(marker)).exists()) return;

  const previous = await getDocsFromServer(collection(db, 'requests'));
  const fileReferences = new Map();
  for (const entry of previous.docs) {
    const fileId = entry.data().file?.fileId;
    if (fileId && !entry.data().file.private) {
      fileReferences.set(fileId, (fileReferences.get(fileId) ?? 0) + 1);
    }
  }
  for (let i = 0; i < previous.docs.length; i += 10) {
    await Promise.all(previous.docs.slice(i, i + 10).map(({ id }) =>
      runTransaction(db, async (transaction) => {
        const request = (await transaction.get(requestRef(id))).data();
        if (!request) return;
        const fileRef = request.ownerUid && !request.file?.private && fileReferences.get(request.file?.fileId) === 1
          ? doc(db, 'files', request.file.fileId) : null;
        const file = fileRef ? (await transaction.get(fileRef)).data() : null;
        if (file && !file.ownerUid) transaction.update(fileRef, { ownerUid: request.ownerUid });
        transaction.set(publicQueueRef(id), publicQueueFields(request));
      }),
    ));
  }
  await setDoc(marker, { migratedAt: serverTimestamp() });
}

export const firestoreMaintenance = {
  // Ancien document unique `queue/main` : sauvegarde d'avant la migration,
  // avec l'ancien PIN en clair. Supprimable seulement une fois migré.
  async hasLegacyBackup() {
    const [legacy, marker] = await Promise.all([
      getDocFromServer(doc(db, 'queue', 'main')), getDocFromServer(doc(db, 'config', 'migration')),
    ]);
    return legacy.exists() && marker.exists();
  },

  async deleteLegacyBackup() {
    if (!(await getDocFromServer(doc(db, 'config', 'migration'))).exists()) {
      throw new Error('La migration n’est pas terminée.');
    }
    await deleteDoc(doc(db, 'queue', 'main'));
  },
};
