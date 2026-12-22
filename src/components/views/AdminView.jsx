import { useState } from 'react';
import {
  Inbox, Loader, Package,
  ThumbsUp, XCircle, Check, CheckCircle2,
  ChevronUp, Trash2, Euro, Mail, AlertTriangle, Pause,
  Printer, Boxes, Images, History, Settings2, MessageSquare,
} from 'lucide-react';
import { adminLink } from '../../constants/views';
import { isLow } from '../../lib/spools';
import StatCell from '../ui/StatCell';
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
import AdminOrphanFiles from '../admin/AdminOrphanFiles';
import PrinterMonitor from '../admin/PrinterMonitor';
import AdminGallery from '../admin/AdminGallery';
import AdminReviews from '../admin/AdminReviews';
import LegacyBackupCleanup from '../admin/LegacyBackupCleanup';
import { backendName } from '../../lib/storage';
import { compareQueueOrder } from '../../lib/queue-order';
import { canManagePayment } from '../../lib/payments';
import { batchQuantity } from '../../lib/batch-progress';
import { isQuoteExpired } from '../../lib/terms';

const DAY = 86_400_000;
const fmtAge = (ms) => (ms < 3_600_000 ? 'moins d\'une heure'
  : ms < DAY ? `${Math.floor(ms / 3_600_000)} h` : `${Math.floor(ms / DAY)} j`);

const SECTION_TITLES = {
  demandes: 'Demandes', imprimante: 'Imprimante', stock: 'Stock', galerie: 'Galerie',
  historique: 'Historique', reglages: 'Réglages',
};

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
          <Icon size={17} aria-hidden="true" /> {label}
          {badges[id] > 0 && <span className="admin-subnav-badge tabular-nums">{badges[id]}</span>}
        </a>
      ))}
    </nav>
  );
}

export default function AdminView({
  section = 'demandes', stats, onSettings,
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
    <div className="admin-layout">
      <AdminNav section={section} badges={badges} />

      <div className="admin-panel">
      <header className="mb-6">
        <h1 className="atelier-display text-3xl font-semibold">{SECTION_TITLES[section] ?? 'Administration'}</h1>
        {section === 'demandes' && stats && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCell label="À valider" value={stats.pending} accent={stats.pending > 0} />
            <StatCell label="En file" value={stats.active} />
            <StatCell label="En cours" value={stats.printing} />
            <StatCell label="Terminées" value={stats.completed} />
          </div>
        )}
      </header>

      {section === 'demandes' && (<>
      {pausedUntil && (
        <p className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="inline-flex items-center gap-2"><Pause size={16} aria-hidden="true" /> La file est en pause.</span>
          <a className="atelier-link" href={adminLink('reglages')}>Gérer la pause</a>
        </p>
      )}

      {replies.length > 0 && (
        <section className="card mb-8 px-5 py-4" aria-labelledby="latest-replies">
          <h2 id="latest-replies" className="mb-1 flex items-center gap-2 font-semibold">
            <MessageSquare size={17} aria-hidden="true" className="text-[var(--brand-solid)]" />
            Réponses des demandeurs
          </h2>
          <ul>
            {replies.map(req => (
              <li key={req.id}>
                <button type="button" className="atelier-link min-h-9 text-sm" onClick={() => onDiscussion(req.id)}>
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
                { label: 'Refuser', icon: XCircle, onClick: () => onReject(req.id) },
                { label: 'Accepter', icon: ThumbsUp, onClick: () => onUpdate(req.id, { status: 'accepted' }) },
              ]}
              secondary={[
                { label: 'Supprimer', icon: Trash2, danger: true, onClick: () => onDelete(req.id) },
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
        {quoted.map(req => {
          const expired = isQuoteExpired(req, now);
          return (
          <AdminCard key={req.id} req={req} onDiscussion={onDiscussion}>
            {req.quotedAt && (
              <p className={`mb-2 text-[13px] font-medium ${now - req.quotedAt > 3 * DAY ? 'text-amber-800' : 'text-zinc-600'}`}>
                {expired ? 'Devis expiré · sans réponse depuis ' : 'Sans réponse depuis '}{fmtAge(now - req.quotedAt)}
              </p>
            )}
            <AdminActions
              primary={[
                { label: expired ? 'Renouveler le devis' : 'Modifier le prix', icon: Euro, onClick: () => onQuote(req.id) },
                ...(expired ? [] : [{ label: 'Relancer', icon: Mail, onClick: () => onRemind(req.id) }]),
              ]}
              secondary={[
                { label: 'Valider sans attendre', icon: ThumbsUp, onClick: () => onUpdate(req.id, { status: 'accepted' }) },
                { label: 'Refuser', icon: XCircle, onClick: () => onReject(req.id) },
                { label: 'Supprimer', icon: Trash2, danger: true, onClick: () => onDelete(req.id) },
              ]}
            />
          </AdminCard>
          );
        })}
      </AdminSection>

      <AdminSection
        title="En impression"
        icon={Loader}
        count={printing.length}
        spinIcon
        emptyMsg="Aucune impression en cours."
        emptyAction={accepted.length > 0 && !pausedUntil
          ? <span>La prochaine pièce de la file est prête à être lancée.</span> : null}
      >
        {printing.map(req => (
          <AdminCard key={req.id} req={req} onDiscussion={onDiscussion} onPrintedQuantity={onPrintedQuantity}
            position={queuePositions[req.id]} scheduleEntry={schedule[req.id]}>
            <AdminActions
              primary={[
                { label: 'Impression échouée', icon: AlertTriangle, onClick: () => onPrintFailure(req) },
                { label: batchQuantity(req) > 1 ? 'Terminer le lot' : 'Terminé', icon: CheckCircle2,
                  onClick: () => onUpdate(req.id, { status: 'completed' }) },
              ]}
              secondary={[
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
                ...(canManagePayment(req) ? [{ label: req.paid ? 'Gérer le paiement' : 'Marquer comme payé', icon: Euro, onClick: () => onPayment(req) }] : []),
                { label: 'Clore la demande', icon: Check, onClick: () => onUpdate(req.id, { status: 'picked_up' }) },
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
        {backendName === 'cloud' && <AdminOrphanFiles />}
        <AdminHistory requests={requests} onPayment={onPayment} onDelete={onDelete} onDiscussion={onDiscussion} defaultOpen />
      </>)}

      {section === 'reglages' && (<>
        {onQueuePause && <QueuePauseSettings pausedUntil={pausedUntil} onSave={onQueuePause} />}
        <section className="card mb-5 flex flex-wrap items-center justify-between gap-3 p-4" aria-labelledby="admin-settings-title">
          <div>
            <h2 id="admin-settings-title" className="font-semibold">Tarifs, promotions et notifications</h2>
            <p className="text-sm text-zinc-600">Prix du filament et de l’heure, promotions en cours.</p>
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
