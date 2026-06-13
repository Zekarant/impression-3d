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
//   files/{fileId}              → métadonnées { name, size, mime, chunkCount }
//   files/{fileId}/chunks/{i}   → un morceau de la data URL base64
// Le document `queue/main` ne stocke alors qu'un descripteur léger
// { name, size, fileId } : il reste minuscule, donc plus jamais de dépassement.
//
// En mode local (sans Firebase), on garde le base64 inline dans localStorage.

import {
  doc, setDoc, deleteDoc, getDocs, collection, query, orderBy,
} from 'firebase/firestore';
import { db, isFirebaseEnabled } from '../firebase/config';
import { uid } from './utils';

// Taille d'un morceau, en caractères base64 (1 char ≈ 1 octet). Marge sous 1 Mio.
const CHUNK_SIZE = 900_000;

// Lit un File en data URL base64.
const readAsDataURL = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

// Écrit les chunks PUIS le doc de métadonnées (en dernier : tant que les méta
// n'existent pas, un fichier partiellement écrit est simplement ignoré).
const storeChunks = async (fileId, meta, dataUrl) => {
  const chunks = [];
  for (let i = 0; i < dataUrl.length; i += CHUNK_SIZE) {
    chunks.push(dataUrl.slice(i, i + CHUNK_SIZE));
  }
  await Promise.all(
    chunks.map((data, i) => setDoc(doc(db, 'files', fileId, 'chunks', String(i)), { i, data })),
  );
  await setDoc(doc(db, 'files', fileId), { ...meta, chunkCount: chunks.length });
};

// Envoie un fichier et renvoie un descripteur léger à stocker dans la file :
//   - mode cloud  : { name, size, fileId }   (fichier découpé dans `files`)
//   - mode local  : { name, size, data }     (base64 dans localStorage)
export async function uploadRequestFile(file) {
  if (!file) return null;
  const dataUrl = await readAsDataURL(file);

  if (!isFirebaseEnabled || !db) {
    return { name: file.name, size: file.size, data: dataUrl };
  }

  const fileId = uid();
  await storeChunks(fileId, { name: file.name, size: file.size, mime: file.type || '' }, dataUrl);
  return { name: file.name, size: file.size, fileId };
}

// Recompose et renvoie la data URL d'un fichier à partir de son descripteur.
// Renvoie null si introuvable. Le résultat (data:…) est directement utilisable
// comme href de téléchargement ou source du visualiseur 3D (aucun souci CORS).
export async function loadRequestFile(descriptor) {
  if (!descriptor) return null;
  if (descriptor.data) return descriptor.data; // base64 inline (local / ancien)
  if (descriptor.url) return descriptor.url;    // ancien lien Storage éventuel
  if (!descriptor.fileId || !isFirebaseEnabled || !db) return null;

  const snap = await getDocs(
    query(collection(db, 'files', descriptor.fileId, 'chunks'), orderBy('i')),
  );
  if (snap.empty) return null;
  return snap.docs.map((d) => d.data().data).join('');
}

// Migre un ancien fichier base64 inline (descripteur { name, size, data }) vers
// la collection `files` découpée, et renvoie le nouveau descripteur léger. Sert
// à « dégonfler » le document `queue/main` des fichiers historiques.
export async function migrateInlineFile(descriptor) {
  if (!isFirebaseEnabled || !db || !descriptor?.data) return descriptor;
  const fileId = uid();
  await storeChunks(
    fileId,
    { name: descriptor.name || 'fichier', size: descriptor.size || 0, mime: '' },
    descriptor.data,
  );
  return { name: descriptor.name, size: descriptor.size, fileId };
}

// Supprime le fichier (chunks + métadonnées) associé à une demande.
// Best-effort, ne lève jamais. Sans effet sur les descripteurs base64 locaux.
export async function deleteRequestFile(descriptor) {
  if (!isFirebaseEnabled || !db || !descriptor?.fileId) return;
  try {
    const snap = await getDocs(collection(db, 'files', descriptor.fileId, 'chunks'));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
    await deleteDoc(doc(db, 'files', descriptor.fileId));
  } catch (e) {
    console.warn('deleteRequestFile failed (ignoré):', e);
  }
}
