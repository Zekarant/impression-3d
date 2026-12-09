import { useState } from 'react';
import { Search, Link2, ExternalLink, Layers, CalendarClock, XCircle, ThumbsUp, ThumbsDown } from 'lucide-react';
import { STATUSES, STATUS_TONES } from '../../constants/statuses';
import { materialName } from '../../constants/materials';
import { formatDate, formatDateTime, formatEuros, cls } from '../../lib/utils';
import Field from '../ui/Field';
import EmptyState from '../ui/EmptyState';
import SectionHeader from '../ui/SectionHeader';
import StatusBadge from '../ui/StatusBadge';
import PrintProgress from '../request/PrintProgress';
import NotificationPrompt from '../auth/NotificationPrompt';

export default function MyRequestsView({ requests, queuePositions, schedule = {}, user, onCancel, onRespondQuote }) {
  // Deux modes :
  //  - Authentifié (Firebase actif + user connecté) : filtrage auto par ownerUid.
  //  - Local (pas d'user) : recherche manuelle par nom comme avant.
  const isAuthMode = !!user;

  const [searchName, setSearchName] = useState('');

  const matches = isAuthMode
    ? requests.filter(r => r.ownerUid === user.uid)
    : searchName.trim()
      ? requests.filter(r =>
          `${r.firstName} ${r.lastName}`.toLowerCase().includes(searchName.toLowerCase())
        )
      : [];

  const sorted = [...matches].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div>
      <SectionHeader
        eyebrow="/ Suivi personnel"
        title="Mes demandes"
        desc={isAuthMode
          ? `Toutes tes commandes, identifiées via ton compte Google (${user.email}).`
          : "Entre ton prénom ou nom pour retrouver tes commandes."}
      />

      {isAuthMode && <NotificationPrompt />}

      {!isAuthMode && (
        <div className="card p-5 mb-6">
          <Field label="Ton nom ou prénom">
            <input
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
        />
      ) : (
        <div className="space-y-3">
          {sorted.map((req) => (
            <MyRequestCard key={req.id} req={req} position={queuePositions[req.id]} scheduleEntry={schedule[req.id]}
              onCancel={isAuthMode ? onCancel : undefined}
              onRespondQuote={isAuthMode ? onRespondQuote : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}

function MyRequestCard({ req, position, scheduleEntry, onCancel, onRespondQuote }) {
  const status = STATUSES[req.status];
  const tone = STATUS_TONES[status.tone];
  const isActive = req.status === 'accepted' || req.status === 'printing';
  const isPending = req.status === 'pending';
  const isQuoted = req.status === 'quoted';
  // Annulable tant que l'impression n'a pas commencé (règles Firestore : pending ou accepted).
  const canCancel = Boolean(onCancel) && (isPending || isQuoted || req.status === 'accepted');
  const showCancelLink = canCancel && !isQuoted; // pour un devis, « Refuser » joue ce rôle
  const isMulti = req.colorType === 'multi' && Array.isArray(req.colors) && req.colors.length > 0;

  return (
    <div className="card card-hover overflow-hidden">
      <div className={`h-1 ${tone.dot}`} />
      <div className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-xl font-semibold text-zinc-900">{req.partName}</h3>
            <div className="text-sm text-zinc-500 mt-0.5 flex items-center gap-2 flex-wrap">
              <span>{req.firstName} {req.lastName} · {formatDate(req.createdAt)}</span>
              {materialName(req.material) && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600">
                  {materialName(req.material)}
                </span>
              )}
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

        {isQuoted && (
          <InfoBlock tone="amber" label="À TOI DE JOUER">
            Le propriétaire a étudié ta demande et te propose un prix. Accepte-le pour entrer en file, ou refuse pour annuler.
          </InfoBlock>
        )}

        {isPending && (
          <InfoBlock tone="amber" label="STATUT">
            Ta demande attend la validation du propriétaire. Tu recevras une position dans la file dès qu'elle sera acceptée.
          </InfoBlock>
        )}

        {isActive && (
          <InfoBlock tone="violet" label="POSITION ACTUELLE">
            <div className="text-3xl font-bold font-mono text-zinc-900">
              #{String(position).padStart(2, '0')}
              {position === 1 && (
                <span className="ml-2 text-xs font-mono brand-text">→ TU ES LE PROCHAIN</span>
              )}
            </div>
          </InfoBlock>
        )}

        {req.status === 'printing' && <PrintProgress req={req} />}

        {req.status === 'accepted' && scheduleEntry && (
          <div className="mt-2 text-xs font-mono text-zinc-500 inline-flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5 text-zinc-400" />
            Passage estimé ≈ {formatDateTime(scheduleEntry.startAt)}
          </div>
        )}

        {req.estimate?.total !== undefined && req.estimate?.total !== null && (
          req.estimate.source === 'quote' ? (
            <InfoBlock tone="violet" label={isQuoted ? 'PRIX PROPOSÉ PAR LE PROPRIÉTAIRE' : 'PRIX CONVENU'}>
              <div className="text-3xl font-bold font-mono text-zinc-900">{req.estimate.total > 0 ? formatEuros(req.estimate.total) : 'Gratuit'}</div>
              {(req.estimate.grams > 0 || req.estimate.hours > 0) && (
                <div className="font-mono text-xs text-zinc-500 mt-1">
                  {req.estimate.grams > 0 && <>{req.estimate.grams.toFixed(0)} g</>}
                  {req.estimate.grams > 0 && req.estimate.hours > 0 && ' · '}
                  {req.estimate.hours > 0 && <>{req.estimate.hours.toFixed(1)} h d'impression</>}
                </div>
              )}
              {isQuoted && onRespondQuote && (
                <div className="mt-3">
                  <div className="text-xs text-zinc-600 mb-2">
                    Ta demande entrera en file dès que tu auras accepté ce prix.
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => onRespondQuote(req.id, true)} className="btn btn-primary">
                      <ThumbsUp className="w-4 h-4" /> ACCEPTER LE PRIX
                    </button>
                    <button type="button" onClick={() => onRespondQuote(req.id, false)} className="btn btn-secondary">
                      <ThumbsDown className="w-4 h-4" /> REFUSER
                    </button>
                  </div>
                </div>
              )}
              {canCancel && !isQuoted && (
                <div className="text-xs text-zinc-500 mt-2">
                  Tu peux encore annuler ta demande tant que l'impression n'a pas commencé.
                </div>
              )}
            </InfoBlock>
          ) : (
            <InfoBlock tone="violet" label="ESTIMATION INDICATIVE">
              <div className="font-mono text-sm">
                ≈ <span className="font-bold text-violet-700">{formatEuros(req.estimate.total)}</span>
                {' · '}{req.estimate.grams?.toFixed(0)} g
                {req.estimate.hours && <> · {req.estimate.hours.toFixed(1)} h</>}
              </div>
            </InfoBlock>
          )
        )}

        {(req.status === 'completed' || req.status === 'picked_up') && req.estimate?.total > 0 && (
          <div className={cls('mt-2 text-sm font-mono', req.paid ? 'text-emerald-700' : 'text-amber-700')}>
            {req.paid ? `✓ Payé · ${formatEuros(req.estimate.total)}` : `À régler : ${formatEuros(req.estimate.total)}`}
          </div>
        )}

        {showCancelLink && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => onCancel(req.id)}
              className="inline-flex items-center gap-1.5 text-xs text-rose-700 hover:underline"
            >
              <XCircle className="w-3.5 h-3.5" /> Annuler ma demande
            </button>
          </div>
        )}

        {req.ownerNotes && (
          <InfoBlock tone="amber" label="NOTE DU PROPRIÉTAIRE">
            <div className="whitespace-pre-wrap text-zinc-700 text-sm">{req.ownerNotes}</div>
          </InfoBlock>
        )}

        {req.link && (
          <a href={req.link} target="_blank" rel="noopener noreferrer"
             className="text-sm inline-flex items-center gap-1 mt-3 text-violet-700 hover:underline">
            <Link2 className="w-3.5 h-3.5" /> Voir le modèle <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>
  );
}

function InfoBlock({ tone, label, children }) {
  const toneClasses = {
    amber:  'border-amber-200 bg-amber-50/60',
    violet: 'border-violet-200 bg-gradient-to-br from-violet-50 to-indigo-50',
  };
  const labelClasses = {
    amber:  'text-amber-700',
    violet: 'text-violet-700',
  };
  return (
    <div className={cls('rounded-lg border p-3 mt-2', toneClasses[tone])}>
      <div className={cls('text-[10px] font-mono tracking-widest font-semibold mb-1', labelClasses[tone])}>
        {label}
      </div>
      <div>{children}</div>
    </div>
  );
}
