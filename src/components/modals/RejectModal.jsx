import { useId, useState } from 'react';
import { ThumbsDown } from 'lucide-react';
import Modal from '../ui/Modal';

export default function RejectModal({ onConfirm, onClose }) {
  const titleId = useId();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const confirm = async () => {
    setSaving(true);
    try {
      await onConfirm(reason.trim() || 'Demande refusée.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={saving ? undefined : onClose} labelledBy={titleId}>
      <div className="flex items-center gap-2 text-sm font-medium text-zinc-700 mb-2">
        <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" /> Refuser la demande
      </div>
      <h3 id={titleId} className="text-2xl font-semibold tracking-tight text-zinc-900 mb-2">Motif du refus</h3>
      <p className="text-sm text-zinc-500 mb-4">
        Ce message sera visible par le demandeur dans « Mes demandes ».
      </p>
      <textarea
        autoFocus
        aria-labelledby={titleId}
        disabled={saving}
        className="field"
        rows={3}
        placeholder="Ex: Pièce trop grosse pour le plateau, fichier corrompu, modèle non imprimable…"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex gap-2 mt-5 justify-end">
        <button type="button" onClick={onClose} disabled={saving} className="btn btn-secondary">Annuler</button>
        <button type="button" onClick={confirm} disabled={saving} className="btn btn-danger">
          {saving ? 'Enregistrement…' : 'Confirmer le refus'}
        </button>
      </div>
    </Modal>
  );
}
