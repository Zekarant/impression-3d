import { safeModelLink } from '../../lib/model-links';
import { useState } from 'react';
import { Search, Link2, ExternalLink, Layers, CalendarClock, XCircle, ThumbsUp, ThumbsDown, Copy, PackageCheck, MessageSquare, Pencil, Star, Check } from 'lucide-react';
import Badge from '../ui/Badge';
import { materialName } from '../../constants/materials';
import { VIEW_LINKS } from '../../constants/views';
import { formatDate, formatDateTime, formatEuros, cls } from '../../lib/utils';
import { canEditRequest } from '../../lib/request-edits';
import { batchQuantity, printedQuantity } from '../../lib/batch-progress';
import { canDownloadQuote } from '../../lib/quote-details';
import { formatPickupDate, officialQuote, PAYMENT_TIMING, PICKUP_METHOD, quoteAcceptanceTime } from '../../lib/quote-order';
import { paidAmount, paymentMethodLabel } from '../../lib/payments';
import { isQuoteExpired, quoteValidUntil } from '../../lib/terms';
import Field from '../ui/Field';
import EmptyState from '../ui/EmptyState';
import SectionHeader from '../ui/SectionHeader';
import StatusBadge from '../ui/StatusBadge';
import PrintProgress from '../request/PrintProgress';
import BatchProgress from '../request/BatchProgress';
import QuoteDetails from '../request/QuoteDetails';
import RequestPdfButton from '../request/RequestPdfButton';
import PrintFeedbackModal from '../modals/PrintFeedbackModal';
import PreviousPrice from '../forms/PreviousPrice';
import QueuePauseNotice from '../request/QueuePauseNotice';
import FileAttachment from '../request/FileAttachment';
import CompletionPhoto from '../request/CompletionPhoto';
import NotificationPrompt from '../auth/NotificationPrompt';
import { useReviewReminders } from '../../hooks/useReviewReminders';

function OrderSummary({ request }) {
  const order = officialQuote(request)?.order;
  const pickupDate = formatPickupDate(order?.pickupBy);
  const acceptedAt = quoteAcceptanceTime(request);
  const quantity = request.quantity ?? 1;
  return (
    <div className="mt-3 space-y-2 border-t border-stone-200 pt-3 text-sm text-stone-700">
      <p>{quantity} {quantity === 1 ? 'pièce' : 'pièces'} · {PICKUP_METHOD}</p>
      {pickupDate && <p>Pièce prête au plus tard le <strong>{pickupDate}</strong>.</p>}
      {acceptedAt && <p>Commande confirmée le {formatDateTime(acceptedAt)}.</p>}
      {(order?.seller || order?.terms) && (
        <details>
          <summary className="cursor-pointer font-medium">Informations et conditions de ce devis</summary>
          {order.seller && <p className="mt-2 whitespace-pre-line break-words">{order.seller}</p>}
          {order.terms && <p className="mt-2 whitespace-pre-line break-words">{order.terms}</p>}
        </details>
      )}
    </div>
  );
}

// Étapes du parcours, dans l'ordre. Une demande refusée ou annulée n'affiche pas la frise.
const STEPS = [
  { status: 'pending', label: 'Envoyée' },
  { status: 'quoted', label: 'Devis' },
  { status: 'accepted', label: 'En file' },
  { status: 'printing', label: 'Impression' },
  { status: 'completed', label: 'Prête' },
  { status: 'picked_up', label: 'Récupérée' },
];

function RequestSteps({ status }) {
  const current = STEPS.findIndex(step => step.status === status);
  if (current === -1) return null;
  return (
    <ol className="mb-4 grid grid-cols-6 gap-1.5" aria-label="Avancement de la demande">
      {STEPS.map((step, index) => {
        const done = index < current || status === 'picked_up';
        const active = index === current && !done;
        return (
          <li key={step.status} aria-current={active ? 'step' : undefined} className="min-w-0">
            <span aria-hidden="true" className={cls(
              'block h-1.5 rounded-full',
              done || active ? 'bg-[var(--brand-solid)]' : 'bg-zinc-200',
              active && status === 'printing' && 'animate-pulse',
            )} />
            <span className={cls(
              'mt-1.5 flex items-center gap-1 truncate text-xs',
              active ? 'font-semibold text-zinc-900' : done ? 'text-zinc-700' : 'text-zinc-500',
            )}>
              {done && <Check size={12} aria-hidden="true" className="shrink-0 text-[var(--brand-solid)]" />}
              {step.label}
              {done && <span className="sr-only"> (fait)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const LONG_DATE = { day: 'numeric', month: 'long', year: 'numeric' };

const actionPriority = { quoted: 2, completed: 1 };
const priority = (req) => (actionPriority[req.status] ?? 0) * 2 + Number(req.lastMessage?.role === 'owner');

export default function MyRequestsView({ requests, queuePositions, schedule = {}, pausedUntil, user, onCancel, onRespondQuote, onRepeat, onDiscussion, onEdit }) {
  // Deux modes :
  //  - Authentifié (Firebase actif + user connecté) : filtrage auto par ownerUid.
  //  - Local (pas d'user) : recherche manuelle par nom comme avant.
  const isAuthMode = !!user;
  const [now] = useState(() => Date.now()); // validité des devis, figée au montage de la vue

  const [searchName, setSearchName] = useState('');
  const { toReview, refresh: refreshReviews } = useReviewReminders(requests, isAuthMode ? user.uid : null);

  const search = searchName.trim().toLowerCase();
  const matches = isAuthMode
    ? requests.filter(r => r.ownerUid === user.uid)
    : search
      ? requests.filter(r =>
          `${r.firstName} ${r.lastName}`.toLowerCase().includes(search)
        )
      : [];

  const sorted = matches.sort((a, b) =>
    priority(b) - priority(a) || b.createdAt - a.createdAt,
  );

  return (
    <div>
      <SectionHeader
        title="Mes demandes"
        desc={isAuthMode
          ? `Toutes tes commandes, identifiées via ton compte Google (${user.email}).`
          : "Entre ton prénom ou nom pour retrouver tes commandes."}
      />

      {pausedUntil && <div className="mb-4"><QueuePauseNotice pausedUntil={pausedUntil} /></div>}
      {isAuthMode && <NotificationPrompt uid={user.uid} />}
      {toReview.size > 0 && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm text-violet-950">
          <Star size={17} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>
            {toReview.size === 1 ? 'Une pièce récupérée attend ta note.' : `${toReview.size} pièces récupérées attendent ta note.`}
            {' '}Ça prend une minute et ça aide les prochains demandeurs.
          </span>
        </p>
      )}

      {!isAuthMode && (
        <div className="card p-5 mb-6">
          <Field label="Ton nom ou prénom" htmlFor="request-search-name">
            <input
              id="request-search-name"
              className="field"
              placeholder="Ex: Marie"
              value={searchName}
              onChange={(e) => setSearchName(e.target.value)}
              autoFocus
            />
          </Field>
        </div>
      )}

      {!isAuthMode && !searchName.trim() ? (
        <EmptyState
          icon={Search}
          title="Cherche tes demandes"
          desc="Tape ton prénom ou nom pour afficher tes commandes."
        />
      ) : sorted.length === 0 ? (
        <EmptyState
          title={isAuthMode ? "Aucune demande pour le moment" : "Aucune demande trouvée"}
          desc={isAuthMode
            ? "Tes futures soumissions apparaîtront ici, automatiquement."
            : `Aucune commande au nom de "${searchName}".`}
        >
          {isAuthMode && <a className="btn btn-primary" href={VIEW_LINKS.new}>Nouvelle demande</a>}
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {sorted.map((req) => (
            <MyRequestCard key={req.id} req={req} position={queuePositions[req.id]} scheduleEntry={schedule[req.id]}
              allowFeedback={isAuthMode}
              needsReview={toReview.has(req.id)}
              quoteExpired={isQuoteExpired(req, now)}
              onFeedbackClosed={refreshReviews}
              onCancel={isAuthMode ? onCancel : undefined}
              onRespondQuote={isAuthMode ? onRespondQuote : undefined}
              onDiscussion={isAuthMode && !req.retentionCleanup && !req.detailsPurgedAt ? onDiscussion : undefined}
              onEdit={isAuthMode ? onEdit : undefined}
              onRepeat={onRepeat} />
          ))}
        </div>
      )}
    </div>
  );
}

function MyRequestCard({ req, position, scheduleEntry, allowFeedback, needsReview, quoteExpired, onFeedbackClosed, onCancel, onRespondQuote, onRepeat, onDiscussion, onEdit }) {
  const modelLink = safeModelLink(req.link);
  const [responding, setResponding] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const isActive = req.status === 'accepted' || req.status === 'printing';
  const isPending = req.status === 'pending';
  const isQuoted = req.status === 'quoted';
  const isReady = req.status === 'completed';
  const isPickedUp = req.status === 'picked_up';
  const quote = officialQuote(req);
  const hasQuote = Number.isFinite(quote?.total);
  const hasEstimate = Number.isFinite(req.estimate?.total) && req.estimate.source !== 'quote';
  const paidQuote = hasQuote && quote.total > 0;
  // Pour un devis, « Refuser » annule déjà la demande.
  const canChange = printedQuantity(req) === 0;
  const showCancelLink = Boolean(onCancel) && canChange && (isPending || req.status === 'accepted');
  const showEditLink = Boolean(onEdit) && canChange && canEditRequest(req.status);
  const quoteTitle = isQuoted ? 'Devis à valider' : isPending || req.status === 'cancelled' || req.status === 'rejected' ? 'Devis proposé' : 'Prix convenu';
  const isMulti = req.colorType === 'multi' && Array.isArray(req.colors) && req.colors.length > 0;
  const received = paidAmount(req);
  const paymentMethod = paymentMethodLabel(req.paymentMethod);
  const showPayment = (isReady || isPickedUp) && (received !== null || paidQuote);
  const paymentText = showPayment && (
    <p className={cls('text-sm font-mono', req.paid ? 'text-emerald-700' : 'text-amber-700')}>
      {req.paid ? ['Payé', formatEuros(received), paymentMethod].filter(Boolean).join(' · ') : `À régler · ${formatEuros(quote.total)}`}
    </p>
  );

  const respond = async (accept) => {
    setResponding(true);
    try {
      await onRespondQuote(req, accept);
    } finally {
      setResponding(false);
    }
  };

  const quoteActions = isQuoted && hasQuote && (onRespondQuote ? (
    <div className="mt-3">
      {quoteExpired ? (
        <p className="mb-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Ce devis n’est plus valable depuis le {formatDate(quoteValidUntil(req.quotedAt), LONG_DATE)}. Écris au propriétaire pour en recevoir un nouveau.
        </p>
      ) : paidQuote ? (
        <p className="mb-2 text-sm text-stone-700">
          Total à régler lors de la remise <strong>{formatEuros(quote.total)}</strong>.{' '}
          <a className="underline underline-offset-2" href={VIEW_LINKS.orderInfo} target="_blank" rel="noopener">
            Modalités de commande (nouvel onglet)
          </a>
        </p>
      ) : <p className="mb-2 text-sm text-stone-700">Accepte le devis pour mettre ta demande en file.</p>}
      {!quoteExpired && quoteValidUntil(req.quotedAt) && (
        <p className="mb-2 text-sm text-stone-600">Valable jusqu’au {formatDate(quoteValidUntil(req.quotedAt), LONG_DATE)}.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {!quoteExpired && <button type="button" onClick={() => respond(true)} disabled={responding} className="btn btn-primary">
          <ThumbsUp className="w-4 h-4 shrink-0" aria-hidden="true" /> {paidQuote ? 'Commande avec obligation de paiement' : 'Accepter le devis gratuit'}
        </button>}
        <button type="button" onClick={() => respond(false)} disabled={responding} className="btn btn-secondary">
          <ThumbsDown className="w-4 h-4" aria-hidden="true" /> Refuser
        </button>
      </div>
    </div>
  ) : (
    <p className="mt-2 text-sm text-stone-700">En mode local, le propriétaire enregistre la réponse au devis.</p>
  ));

  return (
    <article className="card p-5">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-xl font-semibold tracking-tight text-zinc-900">{req.partName}</h3>
            <div className="text-sm text-zinc-600 mt-1 flex items-center gap-2 flex-wrap">
              <span>{req.firstName} {req.lastName} · {formatDate(req.createdAt)}</span>
              {materialName(req.material) && <Badge mono>{materialName(req.material)}</Badge>}
              {isMulti && (
                <span className="inline-flex items-center gap-1">
                  <Layers className="w-3 h-3" />
                  <span className="flex items-center -space-x-0.5">
                    {req.colors.map((c, i) => (
                      <span key={i} className="w-3 h-3 rounded-sm ring-1 ring-zinc-300"
                            style={{ background: c.hex || '#d4d4d8' }} />
                    ))}
                  </span>
                </span>
              )}
            </div>
          </div>
          <StatusBadge status={req.status} />
        </div>

        <RequestSteps status={req.status} />

        {onDiscussion && req.lastMessage?.role === 'owner' && (
          <div className="mb-3 rounded-lg bg-[var(--brand-soft)] p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">Le propriétaire t’a laissé un message.</p>
            <button type="button" className="btn btn-primary" onClick={() => onDiscussion(req.id)}>
              <MessageSquare size={15} aria-hidden="true" /> Répondre
            </button>
          </div>
        )}

        {isQuoted && (hasQuote
          ? <QuoteDetails quote={quote} title={quoteTitle}>
              {paidQuote && <OrderSummary request={req} />}
              {quoteActions}
              {canDownloadQuote(quote) && <RequestPdfButton request={req} />}
            </QuoteDetails>
          : <InfoBlock tone="amber" label={quoteTitle}>Le devis est en attente de confirmation.</InfoBlock>)}

        {isReady && (
          <div className="mt-2 mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
            <p className="flex items-center gap-2 font-semibold text-emerald-900">
              <PackageCheck className="w-5 h-5" aria-hidden="true" /> Prête à récupérer
            </p>
            {paymentText && <div className="mt-1">{paymentText}</div>}
          </div>
        )}

        {isPending && (
          <InfoBlock tone="amber" label="Statut">
            Ta demande attend la validation du propriétaire. Tu recevras une position dans la file dès qu'elle sera acceptée.
          </InfoBlock>
        )}

        {isActive && (position || scheduleEntry) && (
          <InfoBlock tone="violet" label={req.status === 'accepted' ? 'Passage en impression' : 'Position actuelle'}>
            {req.status === 'accepted' && scheduleEntry && (
              <p className="inline-flex items-center gap-1.5 font-semibold text-zinc-900">
                <CalendarClock className="w-4 h-4 shrink-0" aria-hidden="true" />
                Passage estimé le {formatDateTime(scheduleEntry.startAt)}
              </p>
            )}
            {position > 0 && (
              <p className="text-sm text-zinc-700">Position {position} dans la file{position === 1 && req.status === 'accepted' && ' · Tu es le prochain'}</p>
            )}
          </InfoBlock>
        )}

        <BatchProgress request={req} />
        {req.status === 'printing' && <PrintProgress req={req} timeOnly={batchQuantity(req) > 1} />}

        {(hasQuote ? !isQuoted : hasEstimate) && (hasQuote ? (
            <QuoteDetails quote={quote} title={quoteTitle}>
              {paidQuote && (quote.order || quoteAcceptanceTime(req)) && (
                <>
                  <OrderSummary request={req} />
                  {req.status === 'accepted' && <p className="mt-2 text-sm text-stone-700">{PAYMENT_TIMING}.</p>}
                </>
              )}
              {canDownloadQuote(quote) && <RequestPdfButton request={req} />}
              {showCancelLink && (
                <div className="text-xs text-zinc-500 mt-2">
                  Tu peux encore annuler ta demande tant que l'impression n'a pas commencé.
                </div>
              )}
            </QuoteDetails>
          ) : (
            <InfoBlock tone="violet" label="Estimation indicative">
              <div className="font-mono text-sm">
                <PreviousPrice price={req.estimate} className="mr-2" />
                ≈ <span className="font-bold text-violet-700">{formatEuros(req.estimate.total)}</span>
                {Number.isFinite(req.estimate.grams) && <> · {req.estimate.grams.toFixed(0)} g</>}
                {req.estimate.hours > 0 && Number.isFinite(req.estimate.hours) && <> · {req.estimate.hours.toFixed(1)} h</>}
              </div>
            </InfoBlock>
          )
        )}

        {isPickedUp && paymentText && <div className="mt-2">{paymentText}</div>}
        {received !== null && <RequestPdfButton request={req} receipt />}
        {(isReady || isPickedUp) && req.hasCompletionPhoto && (
          <CompletionPhoto key={req.completionPhotoVersion ?? 'legacy'} requestId={req.id} version={req.completionPhotoVersion} />
        )}

        {(showCancelLink || showEditLink) && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {showEditLink && (
              <button type="button" className="atelier-link text-sm" disabled={responding} onClick={() => onEdit(req)}>
                <Pencil size={15} aria-hidden="true" /> Modifier la demande
              </button>
            )}
            {showCancelLink && (
              <button
                type="button"
                onClick={() => onCancel(req.id)}
                className="inline-flex items-center gap-1.5 text-xs text-rose-700 hover:underline"
              >
                <XCircle className="w-3.5 h-3.5" /> Annuler ma demande
              </button>
            )}
          </div>
        )}

        {req.ownerNotes && (
          <InfoBlock tone="amber" label="Note du propriétaire">
            <div className="whitespace-pre-wrap text-zinc-700 text-sm">{req.ownerNotes}</div>
          </InfoBlock>
        )}

        {modelLink && (
          <a href={modelLink} target="_blank" rel="noopener noreferrer"
             className="text-sm inline-flex items-center gap-1 mt-3 text-violet-700 hover:underline">
            <Link2 className="w-3.5 h-3.5" /> Voir le modèle <ExternalLink className="w-3 h-3" />
          </a>
        )}
        {req.file && <div className="mt-3 text-sm"><FileAttachment file={req.file} /></div>}

        {onDiscussion && req.lastMessage?.role !== 'owner' && (
          <div className="mt-4">
            <button type="button" onClick={() => onDiscussion(req.id)} className="atelier-link text-sm">
              <MessageSquare size={15} aria-hidden="true" />
              {req.lastMessage ? 'Voir la discussion' : 'Écrire au propriétaire'}
            </button>
          </div>
        )}

        {(isReady || isPickedUp) && (onRepeat || (isPickedUp && allowFeedback)) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {isPickedUp && allowFeedback && (
              <button type="button" onClick={() => setShowFeedback(true)} className="btn btn-primary">
                <Star size={16} aria-hidden="true" /> {needsReview ? 'Donner mon avis' : 'Retour sur l’impression'}
              </button>
            )}
            {onRepeat && <button type="button" onClick={() => onRepeat(req)} className="btn btn-secondary">
              <Copy className="w-4 h-4" aria-hidden="true" /> Demander à nouveau
            </button>}
          </div>
        )}
        {showFeedback && isPickedUp && allowFeedback &&
          <PrintFeedbackModal request={req} onClose={() => { setShowFeedback(false); onFeedbackClosed?.(); }} />}
      </div>
    </article>
  );
}

function InfoBlock({ tone, label, children }) {
  const toneClasses = {
    amber:  'border-amber-200 bg-amber-50',
    violet: 'border-violet-200 bg-violet-50',
  };
  const labelClasses = {
    amber:  'text-amber-900',
    violet: 'text-violet-800',
  };
  return (
    <div className={cls('rounded-xl border p-3.5 mt-2', toneClasses[tone])}>
      <div className={cls('text-[13px] font-semibold mb-1', labelClasses[tone])}>
        {label}
      </div>
      <div>{children}</div>
    </div>
  );
}
