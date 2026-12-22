import { useState } from 'react';
import { storage } from '../../lib/storage';
import ConfirmModal from '../modals/ConfirmModal';

const formatSize = bytes => `${(bytes / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;

// Libère l'espace Firestore des fichiers qui ne servent plus à aucune demande.
export default function AdminOrphanFiles() {
  const [files, setFiles] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const run = async (task, failure) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await task();
    } catch (reason) {
      console.warn(failure, reason);
      setError(failure);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const scan = () => run(async () => setFiles(await storage.listOrphanFiles()),
    'Impossible de vérifier les fichiers. Réessaie.');

  const cleanup = () => run(async () => {
    let deleted = 0;
    for (const { id } of files) {
      if (await storage.deleteOrphanFile(id)) deleted += 1;
      setFiles(current => current.filter(file => file.id !== id));
    }
    setMessage(deleted === 1 ? '1 fichier supprimé.' : `${deleted} fichiers supprimés.`);
  }, 'Le nettoyage n’est pas terminé. Réessaie pour supprimer les fichiers restants.');

  const total = files?.reduce((sum, file) => sum + file.size, 0) ?? 0;

  return (
    <section className="card my-5 space-y-3 p-4" aria-labelledby="orphan-files-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="orphan-files-title" className="font-semibold">Fichiers inutilisés</h3>
          <p className="text-sm text-stone-600">Pièces jointes remplacées, retirées ou dont l’envoi a échoué, depuis plus de 24 heures.</p>
        </div>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={scan}>Rechercher</button>
      </div>
      {busy && !confirming && <p role="status" className="text-sm text-stone-600">Vérification en cours…</p>}
      {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {files?.length === 0 && !busy && !message && <p className="text-sm text-stone-600">Aucun fichier inutilisé.</p>}
      {files?.length > 0 && (
        <div className="space-y-3 border-t border-stone-200 pt-3">
          <ul className="max-h-48 space-y-1 overflow-y-auto text-sm text-stone-700">
            {files.map(file => <li key={file.id} className="break-all">{file.name} · {formatSize(file.size)}</li>)}
          </ul>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setConfirming(true)}>
            Supprimer {files.length === 1 ? 'ce fichier' : `ces ${files.length} fichiers`} ({formatSize(total)})
          </button>
        </div>
      )}
      {confirming && (
        <ConfirmModal title="Supprimer les fichiers inutilisés ?"
          message="Aucune demande ne les utilise. Cette action est définitive."
          confirmLabel="Supprimer" danger busy={busy} onConfirm={cleanup} onClose={() => setConfirming(false)} />
      )}
    </section>
  );
}
