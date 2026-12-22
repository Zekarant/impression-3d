// Fichiers qui ne sont plus rattachés à aucune demande : pièce jointe remplacée ou
// retirée par son auteur, envoi interrompu. Un délai évite de toucher à un envoi
// en cours, dont la demande n'est pas encore enregistrée.
const MIN_AGE_MS = 86_400_000;

export function findOrphanFiles(files, requests, now) {
  const used = new Set(requests.map(request => request.file?.fileId).filter(Boolean));
  return files.filter(({ id, createdAt }) =>
    !used.has(id) && Number.isFinite(createdAt) && now - createdAt > MIN_AGE_MS);
}

export function parseFileDocuments(documents = []) {
  return documents.map(({ name, createTime, fields }) => ({
    id: name.split('/').pop(),
    name: fields?.name?.stringValue ?? 'fichier',
    size: Number(fields?.size?.integerValue ?? fields?.size?.doubleValue ?? 0),
    createdAt: Date.parse(createTime),
  }));
}
