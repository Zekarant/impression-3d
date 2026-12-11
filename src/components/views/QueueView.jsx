import { CalendarClock, Clock, Search, Settings2, User } from 'lucide-react';
import { STATUSES } from '../../constants/statuses';
import { adminLink } from '../../constants/views';
import PrintProgress from '../request/PrintProgress';
import QueuePauseNotice from '../request/QueuePauseNotice';
import UrgentBadge from '../request/UrgentBadge';
import EmptyState from '../ui/EmptyState';
import SectionHeader from '../ui/SectionHeader';
import StatusBadge from '../ui/StatusBadge';
import { cls, formatDateTime } from '../../lib/utils';

const inQueue = status => status === 'accepted' || status === 'printing';

// Résumé de la file pour tous : pièces en attente d'impression et prochain passage.
function queueSummary(entries, schedule) {
  const queued = entries.filter(entry => inQueue(entry.status));
  if (!queued.length) return 'Aucune pièce en file pour le moment';
  const next = queued
    .filter(entry => entry.status === 'accepted' && schedule[entry.id])
    .map(entry => schedule[entry.id].startAt)
    .sort((a, b) => a - b)[0];
  const count = `${queued.length} pièce${queued.length > 1 ? 's' : ''} en file`;
  return next ? `${count} · prochain passage estimé le ${formatDateTime(next)}` : count;
}

export default function QueueView({
  requests, allEntries = requests, hasRequests, queuePositions, schedule = {}, isAdmin, pausedUntil,
  ownRequests = {}, search, setSearch, statusFilter, setStatusFilter,
}) {
  return (
    <div>
      <SectionHeader title="File d’attente"
        desc={`${queueSummary(allEntries, schedule)}.${isAdmin ? '' : ' Les dates sont estimées.'}`}>
        {pausedUntil && <QueuePauseNotice pausedUntil={pausedUntil} />}
      </SectionHeader>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        {isAdmin && <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Rechercher par nom ou pièce"
            placeholder="Rechercher par nom ou pièce…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="field"
            style={{ paddingLeft: '2.25rem' }}
          />
        </div>}
        <select
          aria-label="Filtrer par statut"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="field max-w-[220px] text-sm"
        >
          <option value="active">Actives uniquement</option>
          <option value="all">Tout afficher</option>
          <option value="pending">À valider</option>
          <option value="quoted">Devis envoyés</option>
          <option value="accepted">En file</option>
          <option value="printing">En impression</option>
          <option value="completed">Terminées</option>
          <option value="picked_up">Récupérées</option>
          <option value="cancelled">Annulées</option>
          <option value="rejected">Refusées</option>
        </select>
        {isAdmin && <a href={adminLink('demandes')} className="btn btn-secondary">
          <Settings2 className="h-4 w-4" aria-hidden="true" /> Gérer les demandes
        </a>}
      </div>

      {!hasRequests ? (
        <EmptyState
          title="Aucune demande pour le moment"
          desc="Sois le premier à passer une commande via l'onglet « Nouvelle demande »."
        />
      ) : requests.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Aucun résultat"
          desc={isAdmin ? "Essaie d'ajuster ta recherche ou tes filtres." : "Essaie un autre filtre de statut."}
        />
      ) : (
        <ul className="space-y-3">
          {requests.map(entry => (
            <li key={entry.id}>
              <QueueCard entry={entry} position={queuePositions[entry.id]} scheduleEntry={schedule[entry.id]}
                details={isAdmin ? entry : ownRequests[entry.id]} mine={!isAdmin && Boolean(ownRequests[entry.id])} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Une même carte pour tous. `details` : la demande complète quand on y a accès
// (le propriétaire, ou l'auteur pour ses propres demandes), sinon rien.
function QueueCard({ entry, position, scheduleEntry, details, mine }) {
  const queued = inQueue(entry.status) && position;
  const title = details?.partName || (queued ? `Position ${position} dans la file` : STATUSES[entry.status]?.label ?? 'Demande');
  return (
    <article className={cls('card flex items-start gap-4 p-4 sm:p-5', mine && 'border-violet-300 bg-violet-50/40')}>
      <div className="shrink-0">
        {queued ? (
          <div className="position-badge flex h-12 w-12 flex-col items-center justify-center" aria-label={`Position ${position}`}>
            <span className="text-[8px] tracking-widest opacity-60" aria-hidden="true">N°</span>
            <span className="text-lg font-bold leading-none" aria-hidden="true">{String(position).padStart(2, '0')}</span>
          </div>
        ) : (
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-500">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold leading-tight">
            {title}
            {mine && <span className="ml-2 rounded-full bg-violet-700 px-2 py-0.5 align-middle text-xs font-medium text-white">C’est ta demande</span>}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <UrgentBadge entry={entry} />
            <StatusBadge status={entry.status} />
          </div>
        </div>
        {details && (details.firstName || details.lastName) && !mine && (
          <p className="mt-1 flex items-center gap-1 text-sm text-stone-600">
            <User className="h-3.5 w-3.5" aria-hidden="true" /> {details.firstName} {details.lastName}
          </p>
        )}
        {entry.status === 'accepted' && scheduleEntry && (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-stone-700">
            <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
            Passage estimé le {formatDateTime(scheduleEntry.startAt)}
          </p>
        )}
        {entry.status === 'printing' && <PrintProgress req={entry} />}
      </div>
    </article>
  );
}
