import { useState } from 'react';
import {
  Inbox, Loader, Package, ChevronRight,
  ThumbsUp, ThumbsDown, CheckCircle2, XCircle, Check,
  ChevronUp, Trash2, Euro, Mail, AlertTriangle,
} from 'lucide-react';
import SectionHeader from '../ui/SectionHeader';
import AdminSection from '../admin/AdminSection';
import AdminCard from '../admin/AdminCard';
import AdminActions from '../admin/AdminActions';
import AdminMembers from '../admin/AdminMembers';
import AdminSpools from '../admin/AdminSpools';
import AdminStats from '../admin/AdminStats';
import QueuePauseSettings from '../admin/QueuePauseSettings';
import AdminQueue from '../admin/AdminQueue';
import { compareQueueOrder } from '../../lib/queue-order';

const DAY = 86_400_000;
const fmtAge = (ms) => (ms < 3_600_000 ? 'moins d\'une heure'
  : ms < DAY ? `${Math.floor(ms / 3_600_000)} h` : `${Math.floor(ms / DAY)} j`);

export default function AdminView({
  requests, queuePositions, schedule = {}, members = [],
  spools = [], onAddSpool, onUpdateSpool, onDeleteSpool,
  onUpdate, onQuote, onRemind, onDelete, onReorder, onReject, onDiscussion, onPrintFailure,
  pausedUntil, onQueuePause,
}) {
  const [showHistory, setShowHistory] = useState(false);
  const [now] = useState(() => Date.now()); // âge des devis, figé au montage de la vue

  // Paiement : suivi à la main (espèces, virement…), seulement quand un prix existe.
  const canPay = (req) => req.estimate?.total > 0;
  const togglePaid = (req) => onUpdate(req.id, { paid: !req.paid });

  const pending   = requests.filter(r => r.status === 'pending');
  const quoted    = requests.filter(r => r.status === 'quoted');
  const accepted  = requests.filter(r => r.status === 'accepted').sort(compareQueueOrder);
  const printing  = requests.filter(r => r.status === 'printing');
  const completed = requests.filter(r => r.status === 'completed');
  const history   = requests.filter(r => r.status === 'picked_up' || r.status === 'rejected' || r.status === 'cancelled');
  const replies = onDiscussion ? requests.filter(r => r.lastMessage?.role === 'requester').sort(
    (a, b) => (b.lastMessage.sentAt?.toMillis() ?? 0) - (a.lastMessage.sentAt?.toMillis() ?? 0),
  ) : [];

  return (
    <div>
      <SectionHeader
        eyebrow="/ Tableau de bord"
        title="Administration"
        desc="Valide, refuse, lance les impressions et suis l'historique."
      />

      {onQueuePause && <QueuePauseSettings pausedUntil={pausedUntil} onSave={onQueuePause} />}

      {replies.length > 0 && (
        <section className="card p-4 mb-5" aria-labelledby="latest-replies">
          <h3 id="latest-replies" className="font-semibold mb-2">Réponses des demandeurs</h3>
          <ul className="space-y-1">
            {replies.map(req => (
              <li key={req.id}>
                <button type="button" className="atelier-link text-sm" onClick={() => onDiscussion(req.id)}>
                  {req.partName} · {req.firstName} {req.lastName}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AdminSection
        title="À valider"
        icon={Inbox}
        count={pending.length}
        emphasis={pending.length > 0}
        emptyMsg="Aucune demande en attente de validation."
      >
        {pending.map(req => (
          <AdminCard key={req.id} req={req} onDiscussion={onDiscussion}>
            <AdminActions
              primary={[
                { label: 'ACCEPTER', icon: ThumbsUp, color: 'green', onClick: () => onUpdate(req.id, { status: 'accepted' }) },
                { label: 'REFUSER',  icon: ThumbsDown, color: 'red',  onClick: () => onReject(req.id) },
              ]}
              secondary={[
                { label: 'Supprimer', icon: Trash2, onClick: () => onDelete(req.id) },
              ]}
            />
          </AdminCard>
        ))}
      </AdminSection>

      <AdminSection
        title="Devis envoyés · réponse attendue"
        icon={Euro}
        count={quoted.length}
        emptyMsg="Aucun devis en attente de réponse."
      >
        {quoted.map(req => (
          <AdminCard key={req.id} req={req} onDiscussion={onDiscussion}>
            {req.quotedAt && (
              <div className={`mb-1 text-[11px] font-mono ${now - req.quotedAt > 3 * DAY ? 'text-amber-700' : 'text-zinc-500'}`}>
                sans réponse depuis {fmtAge(now - req.quotedAt)}
              </div>
            )}
            <AdminActions
              primary={[
                { label: 'MODIFIER LE PRIX', icon: Euro, color: 'green', onClick: () => onQuote(req.id) },
                { label: 'RELANCER', icon: Mail, color: 'blue', onClick: () => onRemind(req.id) },
              ]}
              secondary={[
                { label: 'Valider sans attendre', icon: ThumbsUp, onClick: () => onUpdate(req.id, { status: 'accepted' }) },
                { label: 'Refuser', icon: XCircle, onClick: () => onReject(req.id) },
                { label: 'Supprimer', icon: Trash2, onClick: () => onDelete(req.id) },
              ]}
            />
          </AdminCard>
        ))}
      </AdminSection>

      <AdminSection
        title="En impression"
        icon={Loader}
        count={printing.length}
        spinIcon
        emptyMsg="Aucune impression en cours."
      >
        {printing.map(req => (
          <AdminCard key={req.id} req={req} onDiscussion={onDiscussion} position={queuePositions[req.id]} scheduleEntry={schedule[req.id]}>
            <AdminActions
              primary={[
                { label: 'TERMINÉ', icon: CheckCircle2, color: 'green', onClick: () => onUpdate(req.id, { status: 'completed' }) },
              ]}
              secondary={[
                { label: 'Impression échouée', icon: AlertTriangle, onClick: () => onPrintFailure(req) },
                { label: 'Refuser', icon: XCircle, onClick: () => onReject(req.id) },
              ]}
            />
          </AdminCard>
        ))}
      </AdminSection>

      <AdminQueue requests={accepted} queuePositions={queuePositions} schedule={schedule} pausedUntil={pausedUntil}
        onReorder={onReorder} onDiscussion={onDiscussion} onUpdate={onUpdate} onReject={onReject} onDelete={onDelete} />

      <AdminSection
        title="À récupérer"
        icon={Package}
        count={completed.length}
        emptyMsg="Aucune pièce à remettre."
      >
        {completed.map(req => (
          <AdminCard key={req.id} req={req} onDiscussion={onDiscussion}>
            <AdminActions
              primary={[
                { label: 'MARQUER RÉCUPÉRÉ', icon: Check, color: 'green', onClick: () => onUpdate(req.id, { status: 'picked_up' }) },
                ...(canPay(req) ? [{ label: req.paid ? 'PAYÉ ✓' : 'MARQUER PAYÉ', icon: Euro, color: req.paid ? 'blue' : 'green', onClick: () => togglePaid(req) }] : []),
              ]}
              secondary={[
                { label: 'Remettre en file', icon: ChevronUp, onClick: () => onUpdate(req.id, { status: 'accepted' }) },
              ]}
            />
          </AdminCard>
        ))}
      </AdminSection>

      <AdminStats requests={requests} />

      <AdminSpools
        spools={spools}
        onAdd={onAddSpool}
        onUpdate={onUpdateSpool}
        onDelete={onDeleteSpool}
      />

      <AdminMembers members={members} />

      <div className="mt-8 border-t border-zinc-200 pt-6">
        <button
          onClick={() => setShowHistory(!showHistory)}
          className="inline-flex items-center gap-2 text-sm font-mono tracking-wider text-zinc-500 hover:text-zinc-900 transition"
        >
          <ChevronRight className={`w-4 h-4 transition-transform ${showHistory ? 'rotate-90' : ''}`} />
          HISTORIQUE ({history.length})
        </button>
        {showHistory && (
          <div className="mt-4 space-y-2">
            {history.length === 0 ? (
              <div className="text-sm text-zinc-400 italic">Aucun historique pour le moment.</div>
            ) : (
              history
                .sort((a, b) => b.createdAt - a.createdAt)
                .map(req => (
                  <AdminCard key={req.id} req={req} onDiscussion={onDiscussion} compact>
                    {req.status === 'picked_up' && canPay(req) && (
                      <button onClick={() => togglePaid(req)} className="btn-icon mr-2" title={req.paid ? 'Annuler le paiement' : 'Marquer payé'}>
                        <Euro className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => onDelete(req.id)}
                      className="btn-icon"
                      style={{ color: '#dc2626', borderColor: '#fecaca' }}
                      title="Supprimer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </AdminCard>
                ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
