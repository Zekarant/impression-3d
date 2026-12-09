import { User, Layers, Link2, ExternalLink, Euro, CalendarClock, Weight, Check } from 'lucide-react';
import { formatDateTime, formatEuros } from '../../lib/utils';
import { materialName } from '../../constants/materials';
import { formatFilamentUsed } from '../../lib/spools';
import ColorSwatches from '../request/ColorSwatches';
import StatusBadge from '../ui/StatusBadge';
import PrintProgress from '../request/PrintProgress';
import FileAttachment from '../request/FileAttachment';

export default function AdminCard({ req, position, scheduleEntry, compact, children }) {
  return (
    <div className="card p-3">
      <div className="flex flex-wrap items-start gap-3">
        {position !== undefined && (
          <div className="position-badge w-10 h-10 flex flex-col items-center justify-center shrink-0">
            <div className="text-[7px] tracking-widest opacity-60">N°</div>
            <div className="text-sm leading-none font-bold">{String(position).padStart(2, '0')}</div>
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-semibold text-zinc-900 text-base leading-tight">{req.partName}</h4>
            {req.quantity > 1 && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700">×{req.quantity}</span>
            )}
            {req.colorType === 'multi' && req.colors?.length > 0 && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 inline-flex items-center gap-0.5">
                <Layers className="w-2.5 h-2.5" /> MULTI
              </span>
            )}
          </div>
          <div className="text-xs text-zinc-500 flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
            <span className="inline-flex items-center gap-1"><User className="w-3 h-3" /> {req.firstName} {req.lastName}</span>
            <ColorSwatches req={req} size="xs" />
            {materialName(req.material) && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600">
                {materialName(req.material)}
              </span>
            )}
            <span className="font-mono">{formatDateTime(req.createdAt)}</span>
            {req.estimate?.total !== undefined && req.estimate?.total !== null && (
              <span className="inline-flex items-center gap-1 font-mono text-violet-700">
                <Euro className="w-3 h-3" /> {formatEuros(req.estimate.total)}
                {req.paid && <span className="text-emerald-700 inline-flex items-center gap-0.5"><Check className="w-3 h-3" />payé</span>}
              </span>
            )}
          </div>
          {req.filamentUsed?.length > 0 && (
            <div className="mt-1 text-xs inline-flex items-center gap-1 font-mono text-emerald-700" title="Filament décompté du stock">
              <Weight className="w-3 h-3" /> {formatFilamentUsed(req.filamentUsed)}
            </div>
          )}
          {!compact && req.description && (
            <div className="text-xs mt-2 text-zinc-600 italic line-clamp-2">{req.description}</div>
          )}
          {!compact && (req.link || req.file) && (
            <div className="flex flex-wrap gap-3 mt-2 text-xs">
              {req.link && (
                <a href={req.link} target="_blank" rel="noopener noreferrer"
                   className="inline-flex items-center gap-1 text-violet-700 hover:underline">
                  <Link2 className="w-3 h-3" /> Lien externe <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
              {req.file && (req.file.fileId || req.file.url || req.file.data) && (
                <FileAttachment file={req.file} showPreview={false} />
              )}
            </div>
          )}
          {!compact && req.status === 'printing' && <PrintProgress req={req} />}
          {!compact && req.status === 'accepted' && scheduleEntry && (
            <div className="mt-1.5 text-[11px] font-mono text-zinc-500 inline-flex items-center gap-1.5">
              <CalendarClock className="w-3 h-3 text-zinc-400" />
              Passage ≈ {formatDateTime(scheduleEntry.startAt)}
            </div>
          )}
          {compact && (
            <div className="mt-1.5">
              <StatusBadge status={req.status} size="xs" />
              {req.ownerNotes && (
                <span className="ml-2 text-[11px] text-zinc-500">
                  — {req.ownerNotes.slice(0, 60)}{req.ownerNotes.length > 60 ? '…' : ''}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="shrink-0">{children}</div>
      </div>
    </div>
  );
}
