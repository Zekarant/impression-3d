import { Printer, Lock, Unlock, Settings2, LogIn, LogOut, FileText, Plus, User, LayoutDashboard } from 'lucide-react';
import StatCell from '../ui/StatCell';
import TabButton from '../ui/TabButton';

export default function Header({
  tab, setTab,
  isAdmin, onAdminToggle, onSettings,
  stats, unseenCount,
  auth, // { user, signIn, signOut, enabled }
  myUnseenChanges = 0,
}) {
  return (
    <header className="border-b border-zinc-200 bg-white/70 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-11 h-11 rounded-xl brand-gradient flex items-center justify-center shadow-md shadow-violet-500/30">
                <Printer className="w-5 h-5 text-white" />
              </div>
              <div className="absolute -bottom-1 -right-1 w-3 h-3 rounded-full ring-2 ring-white" style={{ background: '#a855f7' }} />
            </div>
            <div>
              <div className="text-[11px] font-mono tracking-[0.2em] text-zinc-500 uppercase">Creality K2 · Station d'impression</div>
              <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 leading-none mt-1">
                File <span className="brand-text">d'attente</span>
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {auth.enabled && (
              auth.user ? (
                <div className="flex items-center gap-2">
                  <div className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white">
                    {auth.user.photoURL ? (
                      <img
                        src={auth.user.photoURL}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded-full"
                      />
                    ) : (
                      <div className="w-5 h-5 rounded-full bg-violet-100 text-violet-700 inline-flex items-center justify-center text-[10px] font-bold">
                        {(auth.user.displayName || auth.user.email || '?')[0].toUpperCase()}
                      </div>
                    )}
                    <span className="text-xs text-zinc-700 truncate max-w-[140px]">
                      {auth.user.displayName || auth.user.email}
                    </span>
                  </div>
                  <button onClick={auth.signOut} className="btn-icon" title="Se déconnecter">
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button onClick={auth.signIn} className="btn btn-secondary">
                  <LogIn className="w-4 h-4" />
                  <span className="hidden sm:inline">CONNEXION GOOGLE</span>
                  <span className="sm:hidden">CONNEXION</span>
                </button>
              )
            )}
            {isAdmin && (
              <button onClick={onSettings} className="btn-icon" title="Paramètres">
                <Settings2 className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onAdminToggle}
              className="btn btn-secondary relative"
              title={isAdmin ? 'Désactiver le mode propriétaire' : 'Activer le mode propriétaire'}
            >
              {isAdmin ? <Unlock className="w-4 h-4 text-violet-600" /> : <Lock className="w-4 h-4" />}
              <span className="hidden sm:inline">{isAdmin ? 'PROPRIÉTAIRE' : 'MODE PROPRIÉTAIRE'}</span>
              <span className="sm:hidden">{isAdmin ? 'ADMIN' : 'PROPRIÉTAIRE'}</span>
              {!isAdmin && unseenCount > 0 && (
                <span
                  className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full text-[10px] font-mono font-bold text-white inline-flex items-center justify-center ring-2 ring-white"
                  style={{ background: 'var(--brand-solid)' }}
                >
                  {unseenCount}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-5">
          <StatCell label="À valider" value={stats.pending} accent={stats.pending > 0} />
          <StatCell label="En file"    value={stats.active} />
          <StatCell label="En cours"   value={stats.printing} />
          <StatCell label="Terminées"  value={stats.completed} />
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-5 sm:px-8 flex flex-wrap border-t border-zinc-200">
        <TabButton active={tab === 'queue'} onClick={() => setTab('queue')}>
          <FileText className="w-4 h-4" /> File d'attente
        </TabButton>
        <TabButton active={tab === 'new'} onClick={() => setTab('new')}>
          <Plus className="w-4 h-4" /> Nouvelle demande
        </TabButton>
        <TabButton
          active={tab === 'mine'}
          onClick={() => setTab('mine')}
          badge={myUnseenChanges}
        >
          <User className="w-4 h-4" /> Mes demandes
        </TabButton>
        {isAdmin && (
          <TabButton
            active={tab === 'admin'}
            onClick={() => setTab('admin')}
            highlight
            badge={stats.pending}
          >
            <LayoutDashboard className="w-4 h-4" /> Admin
          </TabButton>
        )}
      </div>
    </header>
  );
}
