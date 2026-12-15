// Gestion des fichiers joints (STL / 3MF / …) — 100 % gratuit, sans Firebase
// Storage (qui exige le plan payant Blaze).
//
// PROBLÈME HISTORIQUE : les fichiers étaient encodés en base64 et embarqués
// directement dans le document Firestore `queue/main`. Or Firestore limite
// chaque document à 1 Mio. Un seul fichier un peu lourd faisait dépasser la
// limite → l'écriture échouait → les données « disparaissaient ».
//
// SOLUTION (gratuite) : chaque fichier vit dans sa PROPRE collection Firestore,
// découpé en morceaux (« chunks ») de < 1 Mio chacun :
//   privateFiles/{fileId}            → métadonnées et auteur
//   privateFiles/{fileId}/chunks/{i} → un morceau de la data URL base64
// Les anciens descripteurs sans `private` pointent toujours sur `files`.
//
// En mode local (sans Firebase), on garde le base64 inline dans localStorage.

import {
  doc, setDoc, deleteDoc, getDoc, getDocs, getDocsFromServer, collection, query, orderBy, writeBatch,
} from 'firebase/firestore';
import { db, isFirebaseEnabled } from '../firebase/config';
import { uid } from './utils';

// Taille d'un morceau, en caractères base64 (1 char ≈ 1 octet). Marge sous 1 Mio.
const CHUNK_SIZE = 900_000;
const fileCollection = (descriptor) => descriptor.private === true ? 'privateFiles' : 'files';

// Lit un File en data URL base64.
const readAsDataURL = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

// Les métadonnées privées établissent l'auteur avant l'écriture des chunks.
const storeChunks = async (fileId, meta, dataUrl) => {
  const chunks = [];
  for (let i = 0; i < dataUrl.length; i += CHUNK_SIZE) {
    chunks.push(dataUrl.slice(i, i + CHUNK_SIZE));
  }
  await setDoc(doc(db, 'privateFiles', fileId), { ...meta, chunkCount: chunks.length });
  await Promise.all(
    chunks.map((data, i) => setDoc(doc(db, 'privateFiles', fileId, 'chunks', String(i)), { i, data })),
  );
};

// Envoie un fichier et renvoie un descripteur léger à stocker dans la file :
//   - mode cloud  : { name, size, fileId }   (fichier découpé dans `files`)
//   - mode local  : { name, size, data }     (base64 dans localStorage)
export async function uploadRequestFile(file, ownerUid) {
  if (!file) return null;
  const dataUrl = await readAsDataURL(file);

  if (!isFirebaseEnabled || !db) {
    return { name: file.name, size: file.size, data: dataUrl };
  }

  const fileId = uid();
  await storeChunks(fileId, { name: file.name, size: file.size, mime: file.type || '', ownerUid }, dataUrl);
  return { name: file.name, size: file.size, fileId, private: true };
}

// Recompose et renvoie la data URL d'un fichier à partir de son descripteur.
// Renvoie null si introuvable. Le résultat (data:…) est directement utilisable
// comme href de téléchargement ou source du visualiseur 3D (aucun souci CORS).
export async function loadRequestFile(descriptor) {
  if (!descriptor) return null;
  if (descriptor.data) return descriptor.data; // base64 inline (local / ancien)
  if (descriptor.url) return descriptor.url;    // ancien lien Storage éventuel
  if (!descriptor.fileId || !isFirebaseEnabled || !db) return null;

  const path = fileCollection(descriptor);
  const meta = await getDoc(doc(db, path, descriptor.fileId));
  if (!meta.exists()) return null;
  const snap = await getDocs(query(collection(db, path, descriptor.fileId, 'chunks'), orderBy('i')));
  if (snap.empty || snap.docs.length !== meta.data().chunkCount) return null;
  return snap.docs.map((d) => d.data().data).join('');
}

// Migre un ancien fichier base64 inline (descripteur { name, size, data }) vers
// la collection `files` découpée, et renvoie le nouveau descripteur léger. Sert
// à « dégonfler » le document `queue/main` des fichiers historiques.
export async function migrateInlineFile(descriptor, ownerUid) {
  if (!isFirebaseEnabled || !db || !descriptor?.data) return descriptor;
  const fileId = uid();
  await storeChunks(
    fileId,
    { name: descriptor.name || 'fichier', size: descriptor.size || 0, mime: '', ownerUid: ownerUid ?? null },
    descriptor.data,
  );
  return { name: descriptor.name || 'fichier', size: descriptor.size ?? 0, fileId, private: true };
}

// Chaque demande a ses propres chunks : supprimer l'original ne doit pas
// supprimer la pièce jointe d'une nouvelle impression.
export async function copyRequestFile(descriptor, ownerUid) {
  if (!descriptor) return null;
  const { name = 'fichier', size = 0, url } = descriptor;
  if (url && !descriptor.data) return { name, size, url };
  const data = await loadRequestFile(descriptor);
  if (!data) {
    const error = new Error('Fichier de la demande d’origine introuvable');
    error.code = 'repeat-file-missing';
    throw error;
  }
  return migrateInlineFile({
    name,
    size,
    data,
  }, ownerUid);
}

export async function deleteRequestFile(descriptor) {
  if (!isFirebaseEnabled || !db || !descriptor?.fileId) return;
  const path = fileCollection(descriptor);
  const file = doc(db, path, descriptor.fileId);
  // Retirer d'abord les métadonnées ferme l'accès auteur et empêche l'ajout de morceaux.
  await deleteDoc(file);
  const snap = await getDocsFromServer(collection(file, 'chunks'));
  // Un morceau peut approcher 1 Mo, ce qui compte dans la taille du commit.
  const batchSize = 6;
  for (let offset = 0; offset < snap.docs.length; offset += batchSize) {
    const batch = writeBatch(db);
    snap.docs.slice(offset, offset + batchSize).forEach(chunk => batch.delete(chunk.ref));
    await batch.commit();
  }
}
