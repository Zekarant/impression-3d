import { CalendarClock, Search } from 'lucide-react';
import RequestCard from '../request/RequestCard';
import PrintProgress from '../request/PrintProgress';
import QueuePauseNotice from '../request/QueuePauseNotice';
import UrgentBadge from '../request/UrgentBadge';
import EmptyState from '../ui/EmptyState';
import StatusBadge from '../ui/StatusBadge';
import { formatDateTime } from '../../lib/utils';

export default function QueueView({
  requests, hasRequests, queuePositions, schedule = {}, isAdmin, pausedUntil,
  search, setSearch, statusFilter, setStatusFilter,
  onUpdate, onDelete, onMove, onReject,
}) {
  return (
    <div>
      <header className="mb-5">
        <h1 className="atelier-display text-4xl font-bold">File d’attente</h1>
        {!isAdmin && <p className="mt-1 text-sm text-stone-700">Les dates de passage sont estimées.</p>}
        {pausedUntil && <div className="mt-3"><QueuePauseNotice pausedUntil={pausedUntil} /></div>}
      </header>
      <div className="flex flex-wrap gap-3 items-center mb-6">
        {isAdmin && <div className="flex-1 min-w-[200px] relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            aria-label="Rechercher par nom ou pièce"
            placeholder="Rechercher par nom ou pièce…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="field pl-9"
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
        <div className="space-y-3">
          {requests.map((req, idx) => isAdmin ? (
            <RequestCard
              key={req.id}
              req={req}
              position={queuePositions[req.id]}
              scheduleEntry={schedule[req.id]}
              isAdmin={isAdmin}
              queuePaused={Boolean(pausedUntil)}
              isFirst={idx === 0}
              isLast={idx === requests.length - 1}
              onUpdate={onUpdate}
              onDelete={onDelete}
              onMove={onMove}
              onReject={onReject}
            />
          ) : (
            <PublicQueueCard key={req.id} entry={req} position={queuePositions[req.id]} scheduleEntry={schedule[req.id]} />
          ))}
        </div>
      )}
    </div>
  );
}

function PublicQueueCard({ entry, position, scheduleEntry }) {
  return (
    <article className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{position ? `Position ${position} dans la file` : 'Demande d’impression'}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <UrgentBadge entry={entry} />
          <StatusBadge status={entry.status} />
        </div>
      </div>
      {entry.status === 'accepted' && scheduleEntry && (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-stone-700">
          <CalendarClock className="w-4 h-4 shrink-0" aria-hidden="true" />
          Passage estimé le {formatDateTime(scheduleEntry.startAt)}
        </p>
      )}
      {entry.status === 'printing' && <PrintProgress req={entry} />}
    </article>
  );
}
