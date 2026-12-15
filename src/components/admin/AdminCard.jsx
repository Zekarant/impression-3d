import { useState } from 'react';
import { User, Layers, Link2, ExternalLink, Euro, CalendarClock, Weight, Check, MessageSquare, History, Star, Bell, Camera, NotebookPen } from 'lucide-react';
import { formatDateTime, formatEuros } from '../../lib/utils';
import { materialName } from '../../constants/materials';
import { formatFilamentUsed } from '../../lib/spools';
import { paymentMethodLabel } from '../../lib/payments';
import ColorSwatches from '../request/ColorSwatches';
import StatusBadge from '../ui/StatusBadge';
import PrintProgress from '../request/PrintProgress';
import BatchProgress from '../request/BatchProgress';
import FileAttachment from '../request/FileAttachment';
import UrgentBadge from '../request/UrgentBadge';
import CompletionPhoto from '../request/CompletionPhoto';
import StatusAuditModal from '../modals/StatusAuditModal';
import NotificationDeliveryModal from '../modals/NotificationDeliveryModal';
import EditCompletionPhotoModal from '../modals/EditCompletionPhotoModal';
import PrintFeedbackModal from '../modals/PrintFeedbackModal';
import PrintRecipeModal from '../modals/PrintRecipeModal';
import { backendName } from '../../lib/storage';
import { canAttachCompletionPhoto } from '../../lib/completion-photo-access';
import { batchQuantity } from '../../lib/batch-progress';

export default function AdminCard({ req, position, scheduleEntry, compact, children, onDiscussion, onPrintedQuantity, showCompletionDate }) {
  const [dialog, setDialog] = useState(null);
  const canViewFeedback = req.status === 'picked_up' && backendName === 'cloud';
  const canEditPhoto = backendName === 'cloud' && canAttachCompletionPhoto(req);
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
            <UrgentBadge entry={req} />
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
            <span className="font-mono">{showCompletionDate ? `Fin · ${formatDateTime(req.completedAt)}` : formatDateTime(req.createdAt)}</span>
            {req.estimate?.total !== undefined && req.estimate?.total !== null && (
              <span className="inline-flex items-center gap-1 font-mono text-violet-700">
                <Euro className="w-3 h-3" /> {formatEuros(req.estimate.total)}
                {req.paid && <span className="text-emerald-700 inline-flex items-center gap-0.5">
                  <Check className="w-3 h-3" /> {paymentMethodLabel(req.paymentMethod) ?? 'payé'}
                </span>}
              </span>
            )}
          </div>
          {req.filamentUsed?.length > 0 && (
            <div className="mt-1 text-xs inline-flex items-center gap-1 font-mono text-emerald-700" title="Filament décompté du stock">
              <Weight className="w-3 h-3" /> {formatFilamentUsed(req.filamentUsed)}
            </div>
          )}
          {req.failedAttempts?.length > 0 && (
            <details className="mt-2 text-xs text-stone-700">
              <summary className="cursor-pointer">Échecs d’impression ({req.failedAttempts.length})</summary>
              <ul className="mt-1 grid gap-1">
                {req.failedAttempts.map((attempt, index) => (
                  <li key={index}>
                    {formatDateTime(attempt.failedAt)} · {attempt.grams == null
                      ? 'Consommation inconnue'
                      : `${attempt.grams.toLocaleString('fr-FR')} g consommés`}
                    {attempt.filamentUsed?.length > 0 && ` · Décomptés : ${formatFilamentUsed(attempt.filamentUsed)}`}
                  </li>
                ))}
              </ul>
            </details>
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
          <BatchProgress request={req} onUpdate={onPrintedQuantity} />
          {!compact && req.status === 'printing' && <PrintProgress req={req} showEstimateLabel timeOnly={batchQuantity(req) > 1} />}
          {canEditPhoto && req.hasCompletionPhoto && (
            <CompletionPhoto key={req.completionPhotoVersion ?? 'legacy'} requestId={req.id} version={req.completionPhotoVersion} />
          )}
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
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {onDiscussion && !req.retentionCleanup && !req.detailsPurgedAt && (
              <button type="button" onClick={() => onDiscussion(req.id)} className="atelier-link text-sm">
                <MessageSquare size={15} aria-hidden="true" />
                {req.lastMessage?.role === 'requester' ? 'Lire la réponse'
                  : req.lastMessage ? 'Voir la discussion' : 'Demander une précision'}
              </button>
            )}
            <button type="button" onClick={() => setDialog('audit')} className="atelier-link text-sm">
              <History size={15} aria-hidden="true" /> Historique des statuts
            </button>
            <button type="button" onClick={() => setDialog('recipe')} className="atelier-link text-sm">
              <NotebookPen size={15} aria-hidden="true" /> {req.repeatOf ? 'Fiche de réimpression' : 'Fiche d’impression'}
            </button>
            {backendName === 'cloud' && (
              <button type="button" onClick={() => setDialog('delivery')} className="atelier-link text-sm">
                <Bell size={15} aria-hidden="true" /> Notifications
              </button>
            )}
            {canEditPhoto && (
              <button type="button" onClick={() => setDialog('photo')} className="atelier-link min-h-11 text-sm">
                <Camera size={15} aria-hidden="true" /> {req.hasCompletionPhoto ? 'Remplacer la photo' : 'Ajouter une photo'}
              </button>
            )}
            {canViewFeedback && <button type="button" onClick={() => setDialog('feedback')} className="atelier-link text-sm">
              <Star size={15} aria-hidden="true" /> Voir le retour
            </button>}
          </div>
          {dialog === 'audit' && <StatusAuditModal request={req} onClose={() => setDialog(null)} />}
          {dialog === 'recipe' && <PrintRecipeModal request={req} onClose={() => setDialog(null)} />}
          {dialog === 'delivery' && <NotificationDeliveryModal request={req} onClose={() => setDialog(null)} />}
          {dialog === 'photo' && <EditCompletionPhotoModal request={req} onClose={() => setDialog(null)} />}
          {dialog === 'feedback' && canViewFeedback && <PrintFeedbackModal request={req} readOnly canPublish onClose={() => setDialog(null)} />}
        </div>
        <div className="shrink-0">{children}</div>
      </div>
    </div>
  );
}
