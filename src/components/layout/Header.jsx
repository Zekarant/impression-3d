import { Printer, Lock, Unlock, Settings2, LogIn, LogOut, ListOrdered, Plus, User, LayoutDashboard, House, Euro, Images } from 'lucide-react';
import { VIEW_LINKS } from '../../constants/views';
import StatCell from '../ui/StatCell';
import TabButton from '../ui/TabButton';

const navigation = [
  { view: 'home', label: 'Accueil', icon: House },
  { view: 'new', label: 'Nouvelle demande', icon: Plus },
  { view: 'pricing', label: 'Tarifs', icon: Euro },
  { view: 'gallery', label: 'Galerie', icon: Images },
  { view: 'queue', label: "File d’attente", icon: ListOrdered },
  { view: 'mine', label: 'Mes demandes', icon: User },
];

export default function Header({
  tab, isAdmin, onAdminToggle, onSettings, stats, unseenCount, auth, myUnseenChanges = 0,
}) {
  const accountName = auth.user?.displayName || auth.user?.email || '?';

  return (
    <header className="atelier-header">
      <div className="atelier-container">
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <a href={VIEW_LINKS.home} className="flex items-center gap-3" aria-label="Impression 3D, accueil">
            <span className="w-11 h-11 rounded-lg brand-gradient flex items-center justify-center">
              <Printer className="w-5 h-5 text-white" aria-hidden="true" />
            </span>
            <span>
              <span className="atelier-display block text-2xl font-bold leading-none">Impression 3D</span>
              <span className="text-[11px] font-mono text-stone-600">Creality K2 Combo</span>
            </span>
          </a>

          <div className="flex flex-wrap items-center gap-2">
            {auth.enabled && (auth.user ? (
              <>
                <div className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white">
                  {auth.user.photoURL ? (
                    <img src={auth.user.photoURL} alt="" referrerPolicy="no-referrer" className="w-5 h-5 rounded-full" />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-[var(--brand-soft)] text-[var(--brand-solid)] inline-flex items-center justify-center text-[10px] font-bold">
                      {accountName[0].toUpperCase()}
                    </span>
                  )}
                  <span className="text-xs text-stone-700 truncate max-w-[140px]">{accountName}</span>
                </div>
                <button onClick={auth.signOut} className="btn-icon" aria-label="Se déconnecter" title="Se déconnecter">
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <button onClick={auth.signIn} className="btn btn-secondary">
                <LogIn className="w-4 h-4" /> Connexion Google
              </button>
            ))}
            {isAdmin && (
              <button onClick={onSettings} className="btn-icon" aria-label="Paramètres" title="Paramètres">
                <Settings2 className="w-4 h-4" />
              </button>
            )}
            <button type="button" onClick={onAdminToggle} className="btn btn-secondary relative" aria-pressed={isAdmin}>
              {isAdmin ? <Unlock className="w-4 h-4 text-[var(--brand-solid)]" /> : <Lock className="w-4 h-4" />}
              Propriétaire
              {!isAdmin && unseenCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full text-[10px] font-mono font-bold text-white inline-flex items-center justify-center ring-2 ring-white bg-[var(--brand-solid)]">
                  {unseenCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {(tab === 'queue' || tab === 'admin') && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pb-4">
            <StatCell label="À valider" value={stats.pending} accent={stats.pending > 0} />
            <StatCell label="En file" value={stats.active} />
            <StatCell label="En cours" value={stats.printing} />
            <StatCell label="Terminées" value={stats.completed} />
          </div>
        )}

        <nav className="atelier-nav" aria-label="Navigation principale">
          {navigation.map(({ view, label, icon: Icon }) => (
            <TabButton key={view} active={tab === view} href={VIEW_LINKS[view]} badge={view === 'mine' ? myUnseenChanges : undefined}>
              <Icon className="w-4 h-4" aria-hidden="true" /> {label}
            </TabButton>
          ))}
          {isAdmin && (
            <TabButton active={tab === 'admin'} href={VIEW_LINKS.admin} highlight badge={stats.pending}>
              <LayoutDashboard className="w-4 h-4" aria-hidden="true" /> Admin
            </TabButton>
          )}
        </nav>
      </div>
    </header>
  );
}
