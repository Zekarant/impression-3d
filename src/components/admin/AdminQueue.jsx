import { useState } from 'react';
import { ChevronDown, ChevronUp, FileText, Flag, GripVertical, Play, Trash2, XCircle } from 'lucide-react';
import { cls } from '../../lib/utils';
import AdminActions from './AdminActions';
import AdminCard from './AdminCard';
import AdminSection from './AdminSection';

function dropSide(event) {
  const { top, height } = event.currentTarget.getBoundingClientRect();
  return event.clientY < top + height / 2 ? 'before' : 'after';
}

export default function AdminQueue({
  requests, queuePositions, schedule, pausedUntil, onReorder, onDiscussion, onUpdate, onReject, onDelete,
}) {
  const [draggedId, setDraggedId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const canReorder = requests.length > 1;

  const endDrag = () => {
    setDraggedId(null);
    setDropTarget(null);
  };

  const move = async (request, target, side) => {
    if (saving || !target || request.id === target.id) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      if (await onReorder(request.id, target.id, side)) {
        setNotice(`« ${request.partName} » déplacée. Délais mis à jour.`);
      }
    } catch (error) {
      setError(['queue-changed', 'queue-order-full'].includes(error.code)
        ? error.message : 'Impossible de déplacer cette impression. Réessaie.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminSection title="En file d'attente" icon={FileText} count={requests.length} emptyMsg="La file est vide.">
      {requests.length > 0 && (
        <div>
          {canReorder && <p className="mb-2 text-sm text-stone-700">Glisse une pièce à la place voulue, ou utilise les flèches.</p>}
          <p role="status" className="text-sm text-stone-700">{saving ? 'Enregistrement de l’ordre…' : notice}</p>
          {error && <p role="alert" className="mt-1 text-sm text-rose-700">{error}</p>}
          <ol className="space-y-2">
            {requests.map((req, index) => {
              const side = dropTarget?.id === req.id ? dropTarget.side : null;
              const isUrgent = req.urgent === true;
              return (
                <li
                  key={req.id}
                  className={cls(
                    'relative',
                    draggedId === req.id && 'opacity-55',
                    side && "after:pointer-events-none after:absolute after:inset-x-0 after:z-10 after:h-1 after:rounded-full after:bg-[var(--brand-solid)] after:content-['']",
                    side === 'before' && 'after:-top-1.5',
                    side === 'after' && 'after:-bottom-1.5',
                  )}
                  onDragOver={(event) => {
                    if (!draggedId || draggedId === req.id || saving) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    const side = dropSide(event);
                    setDropTarget(current => current?.id === req.id && current.side === side ? current : { id: req.id, side });
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                      setDropTarget(current => current?.id === req.id ? null : current);
                    }
                  }}
                  onDrop={(event) => {
                    if (!draggedId) return;
                    event.preventDefault();
                    const source = requests.find(request => request.id === draggedId);
                    if (source) move(source, req, dropSide(event));
                    endDrag();
                  }}
                >
                  <AdminCard req={req} onDiscussion={onDiscussion} position={queuePositions[req.id]} scheduleEntry={schedule[req.id]}>
                    <div className="flex flex-wrap items-center gap-2">
                      {canReorder && (
                        <span
                          className={cls('btn-icon touch-none select-none', saving ? 'opacity-35' : 'cursor-grab active:cursor-grabbing')}
                          aria-hidden="true"
                          title="Glisser pour déplacer"
                          draggable={!saving}
                          onDragStart={(event) => {
                            event.dataTransfer.setData('text/plain', req.id);
                            event.dataTransfer.effectAllowed = 'move';
                            setDraggedId(req.id);
                          }}
                          onDragEnd={endDrag}
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                      )}
                      <button type="button" onClick={() => move(req, requests[index - 1], 'before')}
                        disabled={saving || index === 0} className="btn-icon" title="Monter" aria-label={`Monter ${req.partName}`}>
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => move(req, requests[index + 1], 'after')}
                        disabled={saving || index === requests.length - 1} className="btn-icon" title="Descendre" aria-label={`Descendre ${req.partName}`}>
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <div className="flex-1" />
                      <AdminActions
                        primary={[
                          { label: 'LANCER', icon: Play, color: 'blue', disabled: saving || Boolean(pausedUntil), onClick: () => onUpdate(req.id, { status: 'printing' }) },
                        ]}
                        secondary={[
                          { label: 'Refuser', icon: XCircle, onClick: () => onReject(req.id) },
                          { label: 'Supprimer', icon: Trash2, onClick: () => onDelete(req.id) },
                        ]}
                      />
                    </div>
                    <button
                      type="button"
                      className="mt-2 btn btn-secondary px-2.5 py-1.5 text-xs"
                      disabled={saving}
                      onClick={() => onUpdate(req.id, { urgent: !isUrgent })}
                    >
                      <Flag size={14} aria-hidden="true" />
                      {isUrgent ? 'Retirer l’urgence' : 'Marquer comme urgente'}
                    </button>
                  </AdminCard>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </AdminSection>
  );
}
