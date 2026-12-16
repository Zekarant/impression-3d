import { Bell, Printer, Lock, Unlock, LogIn, LogOut, ListOrdered, Plus, User, LayoutDashboard, House, Euro, Images } from 'lucide-react';
import { VIEW_LINKS } from '../../constants/views';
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
  tab, isAdmin, onAdminToggle, stats, unseenCount, auth, unreadNotifications = 0, onNotifications,
}) {
  const accountName = auth.user?.displayName || auth.user?.email || '?';
  const notificationsLabel = unreadNotifications === 1 ? 'Notifications (1 non lue)'
    : unreadNotifications > 1 ? `Notifications (${unreadNotifications} non lues)` : 'Notifications';

  return (
    <header className="atelier-header">
      <div className="atelier-container">
        <div className="flex flex-wrap items-center justify-between gap-3 py-2 md:pt-3 md:pb-2">
          <a href={VIEW_LINKS.home} className="flex items-center gap-2.5" aria-label="Impression 3D, accueil">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[var(--brand-solid)]">
              <Printer className="h-[18px] w-[18px] text-white" aria-hidden="true" />
            </span>
            <span>
              <span className="atelier-display block text-[17px] font-semibold leading-tight">Impression 3D</span>
              <span className="block font-mono text-[11px] text-zinc-600">Creality K2 Combo</span>
            </span>
          </a>

          <div className="flex flex-wrap items-center gap-2">
            {auth.enabled && (auth.user ? (
              <>
                <button type="button" className="btn-icon relative h-11 w-11"
                  aria-label={notificationsLabel}
                  aria-haspopup="dialog" title="Notifications" onClick={onNotifications}>
                  <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
                  {unreadNotifications > 0 && (
                    <span aria-hidden="true" className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--brand-solid)] px-1 text-[10px] font-bold text-white ring-2 ring-white">
                      {unreadNotifications > 9 ? '9+' : unreadNotifications}
                    </span>
                  )}
                </button>
                <div className="hidden h-11 items-center gap-2 rounded-[10px] border border-zinc-200 px-3 sm:flex">
                  {auth.user.photoURL ? (
                    <img src={auth.user.photoURL} alt="" referrerPolicy="no-referrer" className="h-6 w-6 rounded-full" />
                  ) : (
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[11px] font-bold text-[var(--brand-solid)]">
                      {accountName[0].toUpperCase()}
                    </span>
                  )}
                  <span className="max-w-[160px] truncate text-[13px] text-zinc-800">{accountName}</span>
                </div>
                <button type="button" onClick={auth.signOut} className="btn-icon h-11 w-11" aria-label="Se déconnecter" title="Se déconnecter">
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <button type="button" onClick={auth.signIn} className="btn btn-secondary">
                  <LogIn className="h-4 w-4" aria-hidden="true" /> Connexion Google
                </button>
                <a className="text-xs text-zinc-600 underline underline-offset-2" href={VIEW_LINKS.privacy}>
                  Confidentialité
                </a>
              </div>
            ))}
            {/* Mode local uniquement : en mode cloud, le compte propriétaire ouvre l'admin tout seul. */}
            {onAdminToggle && (
              <button type="button" onClick={onAdminToggle} className="btn btn-secondary relative" aria-pressed={isAdmin}>
                {isAdmin ? <Unlock className="h-4 w-4 text-[var(--brand-solid)]" aria-hidden="true" /> : <Lock className="h-4 w-4" aria-hidden="true" />}
                Propriétaire
                {!isAdmin && unseenCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--brand-solid)] px-1 text-[10px] font-bold text-white ring-2 ring-white">
                    {unseenCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Sous 768 px, la navigation passe dans la barre d'onglets du bas (MobileTabBar). */}
        <nav className="atelier-nav" aria-label="Navigation principale">
          {navigation.map(({ view, label, icon: Icon }) => (
            <TabButton key={view} active={tab === view} href={VIEW_LINKS[view]}>
              <Icon className="h-4 w-4" aria-hidden="true" /> {label}
            </TabButton>
          ))}
          {isAdmin && (
            <TabButton active={tab === 'admin'} href={VIEW_LINKS.admin} highlight badge={stats.pending}>
              <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> Admin
            </TabButton>
          )}
        </nav>
      </div>
    </header>
  );
}
