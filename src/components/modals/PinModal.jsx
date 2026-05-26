import { useState } from 'react';
import { AlertCircle, Lock } from 'lucide-react';
import Modal from '../ui/Modal';

export default function PinModal({ mode, currentPin, onSubmit, onClose }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    if (mode === 'set') {
      if (value.length < 4) {
        setError('Le PIN doit faire au moins 4 caractères');
        return;
      }
      onSubmit(value);
    } else {
      if (value === currentPin) onSubmit(value);
      else setError('PIN incorrect');
    }
  };

  return (
    <Modal onClose={onClose}>
      <div className="flex items-center gap-2 text-[11px] font-mono tracking-[0.2em] text-zinc-500 mb-2">
        <Lock className="w-3.5 h-3.5" /> {mode === 'set' ? 'DÉFINIR LE PIN' : 'AUTHENTIFICATION'}
      </div>
      <h3 className="text-2xl font-bold text-zinc-900 mb-1">
        {mode === 'set' ? 'Premier accès' : 'Mode propriétaire'}
      </h3>
      <p className="text-sm text-zinc-500 mb-5">
        {mode === 'set'
          ? "Choisis un code PIN (4 caractères minimum) qui te permettra de gérer la file."
          : "Entre ton code PIN pour modifier les statuts."}
      </p>
      <input
        type="password"
        autoFocus
        className="field font-mono tracking-widest text-lg text-center"
        placeholder="••••"
        value={value}
        onChange={(e) => { setValue(e.target.value); setError(''); }}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
      />
      {error && (
        <div className="mt-2 text-sm flex items-center gap-1.5 text-rose-600">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}
      <div className="flex gap-2 mt-5 justify-end">
        <button onClick={onClose} className="btn btn-secondary">ANNULER</button>
        <button onClick={submit} className="btn btn-primary">
          {mode === 'set' ? 'DÉFINIR' : 'VALIDER'}
        </button>
      </div>
    </Modal>
  );
}
