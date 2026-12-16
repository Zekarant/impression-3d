import { officialQuote, printEstimate } from '../../lib/quote-order';
import { safeModelLink } from '../../lib/model-links';
import { useState } from 'react';
import { Layers, Link2, ExternalLink, CalendarClock, Weight, Check, MessageSquare, History, Star, Bell, Camera, NotebookPen } from 'lucide-react';
import { formatDateTime, formatEuros } from '../../lib/utils';
import { materialName } from '../../constants/materials';
import { formatFilamentUsed } from '../../lib/spools';
import { paymentMethodLabel } from '../../lib/payments';
import ColorSwatches from '../request/ColorSwatches';
import StatusBadge from '../ui/StatusBadge';
import Badge from '../ui/Badge';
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

// Outil discret sous une carte (discussion, historique, fiche…).
function Tool({ icon: Icon, children, onClick }) {
  return (
    <button type="button" onClick={onClick}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-md text-[13px] font-medium text-[var(--brand-solid)] hover:underline hover:underline-offset-[3px]">
      <Icon size={15} aria-hidden="true" /> {children}
    </button>
  );
}

export default function AdminCard({ req, position, scheduleEntry, compact, children, onDiscussion, onPrintedQuantity, showCompletionDate }) {
  const modelLink = safeModelLink(req.link);
  const [dialog, setDialog] = useState(null);
  const canViewFeedback = req.status === 'picked_up' && backendName === 'cloud';
  const canEditPhoto = backendName === 'cloud' && canAttachCompletionPhoto(req);
  const amount = printEstimate(req)?.total;
  const hasTotal = Number.isFinite(amount);
  return (
    <article className="card px-4 py-3.5 sm:px-5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        {position !== undefined && (
          <div className="position-badge flex h-10 w-10 shrink-0 items-center justify-center text-sm font-medium"
            aria-label={`Position ${position}`}>
            {String(position).padStart(2, '0')}
          </div>
        )}
        <div className="min-w-0 flex-[999_1_20rem]">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold leading-tight text-zinc-900">{req.partName}</h3>
            <UrgentBadge entry={req} />
            {req.quantity > 1 && <Badge mono>×{req.quantity}</Badge>}
            {req.colorType === 'multi' && req.colors?.length > 0 && <Badge tone="brand" icon={Layers}>Multi</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[13px] text-zinc-600">
            <span>{req.firstName} {req.lastName}</span>
            <ColorSwatches req={req} size="xs" />
            {materialName(req.material) && <Badge mono>{materialName(req.material)}</Badge>}
            <span className="tabular-nums">{showCompletionDate ? `Fin · ${formatDateTime(req.completedAt)}` : formatDateTime(req.createdAt)}</span>
            {hasTotal && (
              <span className="inline-flex items-center gap-1.5 font-medium tabular-nums text-[var(--brand-solid)]">
                {officialQuote(req) ? '' : '≈ '}{formatEuros(amount)}
                {req.paid && <span className="inline-flex items-center gap-0.5 text-emerald-700">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> {paymentMethodLabel(req.paymentMethod) ?? 'payé'}
                </span>}
              </span>
            )}
          </div>
          {req.filamentUsed?.length > 0 && (
            <div className="mt-1.5 inline-flex items-center gap-1 text-[13px] text-emerald-800" title="Filament décompté du stock">
              <Weight className="h-3.5 w-3.5" aria-hidden="true" /> {formatFilamentUsed(req.filamentUsed)}
            </div>
          )}
          {req.failedAttempts?.length > 0 && (
            <details className="mt-2 text-[13px] text-zinc-700">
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
            <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-zinc-700">{req.description}</p>
          )}
          {!compact && (modelLink || req.file) && (
            <div className="mt-2 flex flex-wrap gap-3 text-[13px]">
              {modelLink && (
                <a href={modelLink} target="_blank" rel="noopener noreferrer"
                   className="inline-flex items-center gap-1 text-[var(--brand-solid)] hover:underline">
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" /> Lien externe <ExternalLink className="h-3 w-3" aria-hidden="true" />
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
            <div className="mt-1.5 inline-flex items-center gap-1.5 text-[13px] text-zinc-600">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              Passage ≈ {formatDateTime(scheduleEntry.startAt)}
            </div>
          )}
          {compact && (
            <div className="mt-1.5">
              <StatusBadge status={req.status} size="xs" />
              {req.ownerNotes && (
                <span className="ml-2 text-xs text-zinc-600">
                  — {req.ownerNotes.slice(0, 60)}{req.ownerNotes.length > 60 ? '…' : ''}
                </span>
              )}
            </div>
          )}
          <div className="mt-1.5 flex flex-wrap gap-x-4">
            {onDiscussion && !req.retentionCleanup && !req.detailsPurgedAt && (
              <Tool icon={MessageSquare} onClick={() => onDiscussion(req.id)}>
                {req.lastMessage?.role === 'requester' ? 'Lire la réponse'
                  : req.lastMessage ? 'Voir la discussion' : 'Demander une précision'}
              </Tool>
            )}
            <Tool icon={History} onClick={() => setDialog('audit')}>Historique des statuts</Tool>
            <Tool icon={NotebookPen} onClick={() => setDialog('recipe')}>
              {req.repeatOf ? 'Fiche de réimpression' : 'Fiche d’impression'}
            </Tool>
            {backendName === 'cloud' && <Tool icon={Bell} onClick={() => setDialog('delivery')}>Notifications</Tool>}
            {canEditPhoto && (
              <Tool icon={Camera} onClick={() => setDialog('photo')}>
                {req.hasCompletionPhoto ? 'Remplacer la photo' : 'Ajouter une photo'}
              </Tool>
            )}
            {canViewFeedback && <Tool icon={Star} onClick={() => setDialog('feedback')}>Voir le retour</Tool>}
          </div>
          {dialog === 'audit' && <StatusAuditModal request={req} onClose={() => setDialog(null)} />}
          {dialog === 'recipe' && <PrintRecipeModal request={req} onClose={() => setDialog(null)} />}
          {dialog === 'delivery' && <NotificationDeliveryModal request={req} onClose={() => setDialog(null)} />}
          {dialog === 'photo' && <EditCompletionPhotoModal request={req} onClose={() => setDialog(null)} />}
          {dialog === 'feedback' && canViewFeedback && <PrintFeedbackModal request={req} readOnly canPublish onClose={() => setDialog(null)} />}
        </div>
        <div className="flex-[1_1_auto] sm:flex-none">{children}</div>
      </div>
    </article>
  );
}
