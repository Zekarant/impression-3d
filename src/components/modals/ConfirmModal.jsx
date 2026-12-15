import Modal from '../ui/Modal';

export default function ConfirmModal({ title, message, confirmLabel = 'CONFIRMER', danger, busy, onConfirm, onClose }) {
  return (
    <Modal onClose={busy ? () => {} : onClose}>
      <div className="text-[11px] font-mono tracking-[0.2em] text-zinc-500 mb-2">/ CONFIRMATION</div>
      <h3 className="text-2xl font-bold text-zinc-900 mb-2">{title}</h3>
      <p className="text-sm text-zinc-600 mb-5">{message}</p>
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onClose} disabled={busy} className="btn btn-secondary">ANNULER</button>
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
