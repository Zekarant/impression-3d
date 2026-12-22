import { collection, getDocsFromServer, limit, query, where } from 'firebase/firestore';
import { appCheckHeaders, auth, db } from '../../firebase/config';
import { findOrphanFiles, parseFileDocuments } from '../orphan-files';
import { deleteRequestFile } from '../uploads';

// L'API REST donne la date de création des documents, que le SDK web n'expose pas.
async function listPrivateFiles() {
  const url = new URL(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(db.app.options.projectId)}/databases/(default)/documents/privateFiles`);
  url.searchParams.set('pageSize', '300');
  url.searchParams.append('mask.fieldPaths', 'name');
  url.searchParams.append('mask.fieldPaths', 'size');
  const headers = { Authorization: `Bearer ${await auth.currentUser.getIdToken()}`, ...await appCheckHeaders() };
  const files = [];
  let pageToken;
  do {
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`Lecture des fichiers impossible (HTTP ${response.status}).`);
    const page = await response.json();
    files.push(...parseFileDocuments(page.documents));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return files;
}

export const firestoreFiles = {
  async listOrphanFiles() {
    const files = await listPrivateFiles();
    const requests = await getDocsFromServer(collection(db, 'requests'));
    return findOrphanFiles(files, requests.docs.map(entry => entry.data()), Date.now());
  },

  // Vérifie une dernière fois qu'aucune demande n'utilise le fichier.
  async deleteOrphanFile(id) {
    const users = await getDocsFromServer(query(collection(db, 'requests'), where('file.fileId', '==', id), limit(1)));
    if (!users.empty) return false;
    await deleteRequestFile({ fileId: id, private: true });
    return true;
  },
};
