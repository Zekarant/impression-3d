import { Search } from 'lucide-react';
import RequestCard from '../request/RequestCard';
import EmptyState from '../ui/EmptyState';

export default function QueueView({
  requests, allRequests, queuePositions, schedule = {}, isAdmin,
  search, setSearch, statusFilter, setStatusFilter,
  onUpdate, onDelete, onMove, onReject,
}) {
  return (
    <div>
      <div className="flex flex-wrap gap-3 items-center mb-6">
        <div className="flex-1 min-w-[200px] relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            placeholder="Rechercher par nom ou pièce…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="field pl-9"
          />
        </div>
        <select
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

      {allRequests.length === 0 ? (
        <EmptyState
          title="Aucune demande pour le moment"
          desc="Sois le premier à passer une commande via l'onglet « Nouvelle demande »."
        />
      ) : requests.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Aucun résultat"
          desc="Essaie d'ajuster ta recherche ou tes filtres."
        />
      ) : (
        <div className="space-y-3">
          {requests.map((req, idx) => (
            <RequestCard
              key={req.id}
              req={req}
              position={queuePositions[req.id]}
              scheduleEntry={schedule[req.id]}
              isAdmin={isAdmin}
              isFirst={idx === 0}
              isLast={idx === requests.length - 1}
              onUpdate={onUpdate}
              onDelete={onDelete}
              onMove={onMove}
              onReject={onReject}
            />
          ))}
        </div>
      )}
    </div>
  );
}
