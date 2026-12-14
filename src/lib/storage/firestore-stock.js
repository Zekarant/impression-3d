import { collection, doc, getDocFromServer, getDocsFromServer, runTransaction } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { availableSpoolColors, combineSpoolStock } from '../spools';
import { uid } from '../utils';
import { ensureLegacyMigration } from './firestore-migrations';

// Le document de révision protège le calcul du stock public lorsqu'un autre
// onglet modifie les bobines entre la lecture de la collection et l'écriture.
// La projection n'est publiée que si les couleurs disponibles changent.
export async function transactStock(apply, initializeOnly = false) {
  await ensureLegacyMigration();
  const revisionRef = doc(db, 'config', 'stock');
  const publicRef = doc(db, 'config', 'public');

  for (let attempt = 0; attempt < 5; attempt++) {
    const revision = (await getDocFromServer(revisionRef)).data()?.revision;
    if (initializeOnly && revision) return;

    const snapshot = await getDocsFromServer(collection(db, 'spools'));
    const saved = await runTransaction(db, async (transaction) => {
      const current = (await transaction.get(revisionRef)).data()?.revision;
      if (current !== revision) return false;

      const spools = new Map(snapshot.docs.map(d => [d.id, d.data()]));
      const before = availableSpoolColors([...spools.values()]);
      const { changed, result } = await apply(transaction, spools);
      const after = availableSpoolColors([...spools.values()]);
      if (!revision || JSON.stringify(before) !== JSON.stringify(after)) {
        transaction.set(publicRef, { stockColors: after }, { mergeFields: ['stockColors'] });
      }
      if (!revision || changed) transaction.set(revisionRef, { revision: uid() });
      return { result };
    });
    if (saved) return saved.result;
  }
  throw new Error('Le stock a changé pendant la mise à jour. Réessaie.');
}

export function writeStock(change) {
  return transactStock((transaction, spools) => {
    if (!change) return { changed: false };
    const ref = doc(db, 'spools', change.id);
    if (change.patch) {
      if (!spools.has(change.id)) return { changed: false };
      spools.set(change.id, { ...spools.get(change.id), ...change.patch });
      transaction.set(ref, change.patch, { merge: true });
    } else {
      spools.delete(change.id);
      transaction.delete(ref);
    }
    return { changed: true };
  }, !change);
}

export const firestoreStock = {
  addSpool(spool) {
    return transactStock((transaction, spools) => {
      const combined = combineSpoolStock([...spools.values()], spool);
      spools.set(combined.id, combined);
      transaction.set(doc(db, 'spools', combined.id), combined);
      return { changed: true };
    });
  },
  updateSpool: (id, patch) => writeStock({ id, patch }),
  deleteSpool: (id) => writeStock({ id }),
};
