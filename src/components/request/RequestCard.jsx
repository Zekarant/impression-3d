import { useState } from 'react';
import {
  User, Layers, Link2, ExternalLink, Settings2,
  ChevronUp, ChevronDown, Trash2, Clock, Euro, CalendarClock,
} from 'lucide-react';
import { STATUSES, STATUS_TONES, isActive, isPending } from '../../constants/statuses';
import { materialName } from '../../constants/materials';
import { formatDate, formatDateTime, formatEuros, cls } from '../../lib/utils';
import { formatFilamentUsed } from '../../lib/spools';
import StatusBadge from '../ui/StatusBadge';
import ColorSwatches from './ColorSwatches';
import PrintProgress from './PrintProgress';
import FileAttachment from './FileAttachment';
import UrgentBadge from './UrgentBadge';

export default function RequestCard({ req, position, scheduleEntry, isAdmin, isFirst, isLast, queuePaused, onUpdate, onDelete, onMove, onReject }) {
  const [expanded, setExpanded] = useState(false);
  const status = STATUSES[req.status];
  const tone = STATUS_TONES[status.tone];
  const StatusIcon = status.icon;
  const active = isActive(req.status);
  const pending = isPending(req.status);
  const printing = req.status === 'printing';
  const isMulti = req.colorType === 'multi' && Array.isArray(req.colors) && req.colors.length > 0;

  const hasDetails = req.description || req.link || req.file || req.ownerNotes;
  const canToggle = hasDetails || isAdmin;

  return (
    <div className="card card-hover overflow-hidden">
      {/* Bande de couleur statut en haut */}
      <div className={`h-1 ${tone.dot}`} />

      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-4">
          {/* Position / icône statut */}
          <div className="shrink-0">
            {active ? (
              <div className="position-badge w-14 h-14 flex flex-col items-center justify-center">
                <div className="text-[8px] tracking-widest opacity-60">N°</div>
                <div className="text-xl leading-none font-bold">{String(position).padStart(2, '0')}</div>
              </div>
            ) : pending ? (
              <div className="w-14 h-14 rounded-xl bg-amber-50 border border-amber-200 flex flex-col items-center justify-center text-amber-700">
                <Clock className="w-4 h-4" />
                <div className="text-[8px] font-mono tracking-wider mt-1">À VALIDER</div>
              </div>
            ) : (
              <div className="w-14 h-14 rounded-xl bg-zinc-50 border border-zinc-200 flex items-center justify-center">
                <StatusIcon className={cls('w-5 h-5 text-zinc-500', printing && 'spin-slow')} />
              </div>
            )}
          </div>

          {/* Contenu */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="text-lg font-semibold text-zinc-900 leading-tight">{req.partName}</h3>
              <UrgentBadge entry={req} />
              {req.quantity > 1 && (
                <span className="font-mono text-xs px-1.5 py-0.5 rounded-md bg-zinc-100 text-zinc-700">×{req.quantity}</span>
              )}
              {isMulti && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-700 inline-flex items-center gap-1">
                  <Layers className="w-3 h-3" /> MULTI
                </span>
              )}
            </div>
            <div className="text-sm text-zinc-500 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1"><User className="w-3 h-3" /> {req.firstName} {req.lastName}</span>
              <ColorSwatches req={req} />
              {materialName(req.material) && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600">
                  {materialName(req.material)}
                </span>
              )}
              <span className="font-mono text-xs">{formatDate(req.createdAt)}</span>
              {req.estimate?.total !== undefined && req.estimate?.total !== null && (
                <span className="inline-flex items-center gap-1 font-mono text-xs text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded">
                  <Euro className="w-3 h-3" /> ≈ {formatEuros(req.estimate.total)}
                </span>
              )}
            </div>
          </div>

          {/* Badge statut */}
          <div className="shrink-0 hidden sm:block">
            <StatusBadge status={req.status} />
          </div>
        </div>

        {/* Badge statut mobile */}
        <div className="mt-3 sm:hidden">
          <StatusBadge status={req.status} />
        </div>

        {/* Progression d'impression (toujours visible si en cours) */}
        {printing && <PrintProgress req={req} />}

        {/* Passage estimé pour les demandes en file */}
        {req.status === 'accepted' && scheduleEntry && (
          <div className="mt-2 text-[11px] font-mono text-zinc-500 inline-flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5 text-zinc-400" />
            Passage estimé ≈ {formatDateTime(scheduleEntry.startAt)}
          </div>
        )}

        {canToggle && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="mt-3 text-[11px] font-mono tracking-wider text-zinc-400 hover:text-zinc-700 transition-colors"
          >
            {expanded ? '— MASQUER LES DÉTAILS' : '+ AFFICHER LES DÉTAILS'}
          </button>
        )}

        {expanded && (
          <div className="mt-4 pt-4 border-t border-dashed border-zinc-200 space-y-3 text-sm">
            {req.description && (
              <Detail label="DESCRIPTION">
                <div className="whitespace-pre-wrap text-zinc-700">{req.description}</div>
              </Detail>
            )}
            {req.link && (
              <Detail label="LIEN">
                <a href={req.link} target="_blank" rel="noopener noreferrer"
                   className="inline-flex items-center gap-1.5 text-violet-700 hover:text-violet-900 hover:underline break-all">
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                  {req.link}
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </Detail>
            )}
            {req.file && (req.file.fileId || req.file.url || req.file.data) && (
              <Detail label="FICHIER">
                <FileAttachment file={req.file} />
              </Detail>
            )}
            {req.estimate?.total !== undefined && req.estimate?.total !== null && (
              <Detail label={req.estimate.source === 'quote' ? 'PRIX ANNONCÉ' : 'ESTIMATION'}>
                <div className="text-xs text-zinc-600 font-mono">
                  ≈ <span className="text-violet-700 font-semibold">{formatEuros(req.estimate.total)}</span>
                  {' · '}
                  {req.estimate.grams?.toFixed(0)} g
                  {req.estimate.hours && <> · {req.estimate.hours.toFixed(1)} h</>}
                </div>
                <div className="text-[10px] text-zinc-400 mt-0.5">{{ quote: 'Devis établi par le propriétaire à la validation.', gcode: 'Lue dans le G-code joint.', manual: 'Poids et durée saisis par le demandeur.' }[req.estimate.source] || 'Estimation indicative basée sur le volume STL.'}</div>
              </Detail>
            )}
            {isAdmin && req.filamentUsed?.length > 0 && (
              <Detail label="FILAMENT UTILISÉ">
                <div className="text-xs text-emerald-700 font-mono">{formatFilamentUsed(req.filamentUsed)}</div>
              </Detail>
            )}
            {req.ownerNotes && !isAdmin && (
              <div className="layer-hint p-3 rounded-lg border-l-2 border-violet-500 bg-violet-50/40">
                <div className="text-[10px] font-mono tracking-widest text-violet-700 mb-1">NOTE DU PROPRIÉTAIRE</div>
                <div className="whitespace-pre-wrap text-zinc-700">{req.ownerNotes}</div>
              </div>
            )}

            {isAdmin && (
              <AdminControls
                req={req}
                isFirst={isFirst}
                isLast={isLast}
                active={active}
                queuePaused={queuePaused}
                onUpdate={onUpdate}
                onDelete={onDelete}
                onMove={onMove}
                onReject={onReject}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Detail({ label, children }) {
  return (
    <div>
      <div className="text-[10px] font-mono tracking-widest text-zinc-400 mb-1">{label}</div>
      {children}
    </div>
  );
}

function AdminControls({ req, isFirst, isLast, active, queuePaused, onUpdate, onDelete, onMove, onReject }) {
  return (
    <div className="mt-2 pt-4 border-t border-zinc-200 -mx-5 -mb-5 px-5 py-4 bg-zinc-50/70 rounded-b-2xl">
      <div className="text-[10px] font-mono tracking-widest text-zinc-500 mb-3 inline-flex items-center gap-1.5">
        <Settings2 className="w-3 h-3" /> CONTRÔLES PROPRIÉTAIRE
      </div>

      <div className="flex flex-wrap gap-1.5 mb-3">
        {Object.entries(STATUSES).map(([key, s]) => {
          const Icon = s.icon;
          const tone = STATUS_TONES[s.tone];
          const selected = req.status === key;
          return (
            <button
              key={key}
              disabled={queuePaused && key === 'printing' && !selected}
              onClick={() => key === 'rejected' ? onReject(req.id) : onUpdate(req.id, { status: key })}
              className={cls(
                'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-50',
                selected
                  ? `${tone.bg} ${tone.text} ${tone.border} font-medium`
                  : 'bg-white border-zinc-200 text-zinc-600 hover:border-zinc-300',
              )}
            >
              <Icon className="w-3 h-3" /> {s.shortLabel || s.label}
            </button>
          );
        })}
      </div>

      <textarea
        placeholder="Note pour le demandeur (optionnel)…"
        value={req.ownerNotes || ''}
        onChange={(e) => onUpdate(req.id, { ownerNotes: e.target.value })}
        className="field text-sm mb-3"
        rows={2}
      />

      <div className="flex flex-wrap gap-2">
        {active && (
          <>
            <button onClick={() => onMove(req.id, -1)} disabled={isFirst} className="btn-icon" title="Monter">
              <ChevronUp className="w-4 h-4" />
            </button>
            <button onClick={() => onMove(req.id, 1)} disabled={isLast} className="btn-icon" title="Descendre">
              <ChevronDown className="w-4 h-4" />
            </button>
          </>
        )}
        <button
          onClick={() => onDelete(req.id)}
          className="ml-auto btn-icon"
          style={{ color: '#dc2626', borderColor: '#fecaca' }}
          title="Supprimer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
