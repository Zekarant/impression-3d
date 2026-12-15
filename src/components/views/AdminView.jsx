import { useState } from 'react';
import {
  Inbox, Loader, Package,
  ThumbsUp, ThumbsDown, CheckCircle2, XCircle, Check,
  ChevronUp, Trash2, Euro, Mail, AlertTriangle,
  Printer, Boxes, Images, History, Settings2,
} from 'lucide-react';
import { adminLink } from '../../constants/views';
import { isLow } from '../../lib/spools';
import SectionHeader from '../ui/SectionHeader';
import AdminSection from '../admin/AdminSection';
import AdminCard from '../admin/AdminCard';
import AdminActions from '../admin/AdminActions';
import AdminMembers from '../admin/AdminMembers';
import AdminSpools from '../admin/AdminSpools';
import AdminStats from '../admin/AdminStats';
import QueuePauseSettings from '../admin/QueuePauseSettings';
import AdminQueue from '../admin/AdminQueue';
import AdminHistory from '../admin/AdminHistory';
import AdminRetention from '../admin/AdminRetention';
import PrinterMonitor from '../admin/PrinterMonitor';
import AdminGallery from '../admin/AdminGallery';
import AdminReviews from '../admin/AdminReviews';
import LegacyBackupCleanup from '../admin/LegacyBackupCleanup';
import { backendName } from '../../lib/storage';
import { compareQueueOrder } from '../../lib/queue-order';
import { canManagePayment } from '../../lib/payments';
import { batchQuantity } from '../../lib/batch-progress';

const DAY = 86_400_000;
const fmtAge = (ms) => (ms < 3_600_000 ? 'moins d\'une heure'
  : ms < DAY ? `${Math.floor(ms / 3_600_000)} h` : `${Math.floor(ms / DAY)} j`);

function AdminNav({ section, badges }) {
  const items = [
    { id: 'demandes', label: 'Demandes', icon: Inbox },
    { id: 'imprimante', label: 'Imprimante', icon: Printer },
    { id: 'stock', label: 'Stock', icon: Boxes },
    ...(backendName === 'cloud' ? [{ id: 'galerie', label: 'Galerie', icon: Images }] : []),
    { id: 'historique', label: 'Historique', icon: History },
    { id: 'reglages', label: 'Réglages', icon: Settings2 },
  ];
  return (
    <nav className="admin-subnav" aria-label="Sections de l’administration">
      {items.map(({ id, label, icon: Icon }) => (
        <a key={id} href={adminLink(id)} aria-current={section === id ? 'page' : undefined}>
          <Icon size={16} aria-hidden="true" /> {label}
          {badges[id] > 0 && <span className="admin-subnav-badge font-mono">{badges[id]}</span>}
        </a>
      ))}
    </nav>
  );
}

export default function AdminView({
  section = 'demandes', onSettings,
  requests, queuePositions, schedule = {}, members = [],
  spools = [], onAddSpool, onUpdateSpool, onDeleteSpool,
  onUpdate, onQuote, onPayment, onRemind, onDelete, onReorder, onReject, onDiscussion, onPrintFailure, onPrintedQuantity,
  pausedUntil, onQueuePause,
}) {
  const [now] = useState(() => Date.now()); // âge des devis, figé au montage de la vue

  const pending   = requests.filter(r => r.status === 'pending');
  const quoted    = requests.filter(r => r.status === 'quoted');
  const accepted  = requests.filter(r => r.status === 'accepted').sort(compareQueueOrder);
  const printing  = requests.filter(r => r.status === 'printing');
  const completed = requests.filter(r => r.status === 'completed');
  const replies = onDiscussion ? requests.filter(r => r.lastMessage?.role === 'requester').sort(
    (a, b) => (b.lastMessage.sentAt?.toMillis() ?? 0) - (a.lastMessage.sentAt?.toMillis() ?? 0),
  ) : [];

  const badges = { demandes: pending.length + replies.length, stock: spools.filter(isLow).length };

  return (
    <div>
      <SectionHeader title="Administration" />
      <AdminNav section={section} badges={badges} />

      <div className="admin-panel">
      {section === 'demandes' && (<>
      {pausedUntil && (
        <p className="card mb-5 p-3 text-sm text-amber-800">
          La file est en pause. <a className="atelier-link" href={adminLink('reglages')}>Gérer la pause</a>
        </p>
      )}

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
          <AdminCard key={req.id} req={req} onDiscussion={onDiscussion} onPrintedQuantity={onPrintedQuantity}
            position={queuePositions[req.id]} scheduleEntry={schedule[req.id]}>
            <AdminActions
              primary={[
                { label: batchQuantity(req) > 1 ? 'TERMINER LE LOT' : 'TERMINÉ', icon: CheckCircle2, color: 'green',
                  onClick: () => onUpdate(req.id, { status: 'completed' }) },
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
                { label: 'CLORE LA DEMANDE', icon: Check, color: 'green', onClick: () => onUpdate(req.id, { status: 'picked_up' }) },
                ...(canManagePayment(req) ? [{ label: req.paid ? 'GÉRER LE PAIEMENT' : 'MARQUER COMME PAYÉ', icon: Euro, color: req.paid ? 'blue' : 'green', onClick: () => onPayment(req) }] : []),
              ]}
              secondary={[
                { label: 'Remettre en file', icon: ChevronUp, onClick: () => onUpdate(req.id, { status: 'accepted' }) },
              ]}
            />
          </AdminCard>
        ))}
      </AdminSection>
      </>)}

      {section === 'imprimante' && <PrinterMonitor />}

      {section === 'stock' && (
        <AdminSpools spools={spools} requests={requests} onAdd={onAddSpool} onUpdate={onUpdateSpool} onDelete={onDeleteSpool} />
      )}

      {section === 'galerie' && backendName === 'cloud' && <AdminGallery />}

      {section === 'historique' && (<>
        <AdminStats requests={requests} />
        {backendName === 'cloud' && <AdminRetention requests={requests} />}
        <AdminHistory requests={requests} onPayment={onPayment} onDelete={onDelete} onDiscussion={onDiscussion} defaultOpen />
      </>)}

      {section === 'reglages' && (<>
        {onQueuePause && <QueuePauseSettings pausedUntil={pausedUntil} onSave={onQueuePause} />}
        <section className="card mb-5 flex flex-wrap items-center justify-between gap-3 p-4" aria-labelledby="admin-settings-title">
          <div>
            <h3 id="admin-settings-title" className="font-semibold">Tarifs, promotions et notifications</h3>
            <p className="text-sm text-zinc-500">Prix du filament et de l’heure, promotions en cours, webhook Discord ou Slack.</p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onSettings}>
            <Settings2 size={16} aria-hidden="true" /> Modifier
          </button>
        </section>
        {backendName === 'cloud' && <LegacyBackupCleanup />}
        {backendName === 'cloud' && <AdminReviews requests={requests} />}
        <AdminMembers members={members} />
      </>)}
      </div>
    </div>
  );
}
