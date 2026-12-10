import { useState } from 'react';
import QueuePauseNotice from '../request/QueuePauseNotice';

function localInputValue(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return new Date(timestamp - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function QueuePauseSettings({ pausedUntil, onSave }) {
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const open = () => {
    setDate(localInputValue(pausedUntil));
    setError('');
    setEditing(true);
  };

  const save = async (until) => {
    setSaving(true);
    setError('');
    try {
      await onSave(until);
      setEditing(false);
    } catch (error) {
      setError(error.code === 'invalid-pause-date' ? error.message : 'Impossible d’enregistrer la pause. Réessaie.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card p-4 mb-5 space-y-3" aria-labelledby="queue-pause-title">
      <h3 id="queue-pause-title" className="font-semibold">Pause de la file</h3>
      <QueuePauseNotice pausedUntil={pausedUntil} />
      {editing ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          save(Date.parse(date));
        }}>
          <label className="block text-sm">
            Date et heure de reprise <span className="text-stone-600">(heure locale)</span>
            <input type="datetime-local" value={date} onChange={(event) => setDate(event.target.value)}
              className="field mt-1" required disabled={saving} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer la pause'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => {
            setEditing(false);
            setError('');
          }}>Annuler</button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" onClick={open} disabled={saving}>
            {pausedUntil ? 'Modifier la reprise' : 'Mettre la file en pause'}
          </button>
          {pausedUntil && (
            <button type="button" className="btn btn-primary" onClick={() => save(null)} disabled={saving}>
              Reprendre maintenant
            </button>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    </section>
  );
}
