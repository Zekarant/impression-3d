import { useState } from 'react';
import { ThumbsDown } from 'lucide-react';
import Modal from '../ui/Modal';

export default function RejectModal({ onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  return (
    <Modal onClose={onClose}>
      <div className="flex items-center gap-2 text-[11px] font-mono tracking-[0.2em] text-zinc-500 mb-2">
        <ThumbsDown className="w-3.5 h-3.5" /> REFUSER LA DEMANDE
      </div>
      <h3 className="text-2xl font-bold text-zinc-900 mb-2">Motif du refus</h3>
      <p className="text-sm text-zinc-500 mb-4">
        Ce message sera visible par le demandeur dans « Mes demandes ».
      </p>
      <textarea
        autoFocus
        className="field"
        rows={3}
        placeholder="Ex: Pièce trop grosse pour le plateau, fichier corrompu, modèle non imprimable…"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex gap-2 mt-5 justify-end">
        <button onClick={onClose} className="btn btn-secondary">ANNULER</button>
        <button
          onClick={() => onConfirm(reason.trim() || 'Demande refusée.')}
          className="btn btn-danger"
        >
          CONFIRMER LE REFUS
        </button>
      </div>
    </Modal>
  );
}
