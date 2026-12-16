import { Users } from 'lucide-react';
import { isAdminEmail } from '../../constants/admin';
import { formatDateTime } from '../../lib/utils';
import AdminSection from './AdminSection';

export default function AdminMembers({ members }) {
  return (
    <AdminSection
      title="Membres"
      icon={Users}
      count={members.length}
      emptyMsg="Aucun membre n'a encore ouvert l'app."
    >
      {members.map((m) => {
        const isAdmin = isAdminEmail(m.email);
        const lastSeen = m.lastSeenAt?.toDate?.() || (m.lastSeenAt?.seconds && new Date(m.lastSeenAt.seconds * 1000));
        return (
          <div key={m.uid} className="card p-3 flex items-center gap-3">
            {m.photoURL ? (
              <img
                src={m.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-violet-100 text-violet-700 inline-flex items-center justify-center text-sm font-bold shrink-0">
                {(m.displayName || m.email || '?')[0].toUpperCase()}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-zinc-900 truncate">
                  {m.displayName || '—'}
                </span>
                {isAdmin && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--brand-solid)] text-white">
                    ADMIN
                  </span>
                )}
              </div>
              <div className="text-xs text-zinc-500 truncate">{m.email}</div>
            </div>
            {lastSeen && (
              <div className="text-[10px] font-mono text-zinc-400 text-right shrink-0">
                <div>VU</div>
                <div>{formatDateTime(lastSeen.getTime())}</div>
              </div>
            )}
          </div>
        );
      })}
    </AdminSection>
  );
}
