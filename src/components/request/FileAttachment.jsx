// Affiche un fichier joint : bouton de téléchargement (qui recompose le fichier
// depuis ses chunks Firestore au clic) + aperçu 3D optionnel.
//
// Le fichier n'est PAS chargé tant que l'utilisateur ne clique pas : on évite
// de lire tous les chunks de toutes les demandes au rendu de la liste.

import { useState } from 'react';
import { Upload, Download, Loader } from 'lucide-react';
import { loadRequestFile } from '../../lib/uploads';
import ModelViewer from './ModelViewer';

export default function FileAttachment({ file, showPreview = true }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  if (!file || !(file.fileId || file.url || file.data)) return null;

  const handleDownload = async () => {
    setLoading(true);
    setError(false);
    try {
      const url = await loadRequestFile(file);
      if (!url) throw new Error('not-found');
      const a = document.createElement('a');
      const external = url.startsWith('https://');
      const objectUrl = external ? null : URL.createObjectURL(new Blob(
        [await (await fetch(url)).arrayBuffer()], { type: 'application/octet-stream' },
      ));
      a.href = external ? url : objectUrl;
      a.download = file.name || 'fichier';
      if (external) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <button
        onClick={handleDownload}
        disabled={loading}
        className="inline-flex items-center gap-1.5 text-violet-700 hover:text-violet-900 hover:underline disabled:opacity-60"
      >
        {loading ? <Loader className="w-3.5 h-3.5 spin-slow" /> : <Upload className="w-3.5 h-3.5" />}
        {file.name}
        {typeof file.size === 'number' && (
          <span className="text-zinc-500 text-xs">({Math.round(file.size / 1024)} ko)</span>
        )}
        <Download className="w-3 h-3 shrink-0" />
      </button>
      {error && (
        <div className="text-xs text-rose-600 mt-1">Téléchargement impossible (fichier introuvable).</div>
      )}
      {showPreview && <ModelViewer file={file} />}
    </div>
  );
}
