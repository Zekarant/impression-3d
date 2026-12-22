import { useId } from 'react';
import Modal from '../ui/Modal';

export default function ConfirmModal({ title, message, confirmLabel = 'Confirmer', danger, busy, onConfirm, onClose }) {
  const titleId = useId();
  return (
    <Modal onClose={busy ? undefined : onClose} labelledBy={titleId}>
      <h3 id={titleId} className="text-2xl font-semibold tracking-tight text-zinc-900 mb-2">{title}</h3>
      <p className="text-sm text-zinc-600 mb-5">{message}</p>
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onClose} disabled={busy} className="btn btn-secondary">Annuler</button>
        <button
          type="button" onClick={onConfirm} disabled={busy}
          className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
        >
          {busy ? 'En cours…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
