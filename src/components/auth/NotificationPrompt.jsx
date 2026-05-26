// Bandeau d'activation des notifications navigateur.
// S'affiche uniquement si :
//  - les notifs sont supportées par le navigateur
//  - la permission n'a pas encore été demandée (statut "default")
// Une fois la permission accordée OU refusée, le bandeau disparaît
// (et reste caché entre les rechargements car Notification.permission est
//  persistée par le navigateur).

import { useState } from 'react';
import { Bell, X } from 'lucide-react';
import { isSupported, getPermission, requestPermission } from '../../lib/notifications';

export default function NotificationPrompt() {
  const [permission, setPermission] = useState(() => getPermission());
  const [dismissed, setDismissed] = useState(false);

  if (!isSupported() || permission !== 'default' || dismissed) return null;

  const handleActivate = async () => {
    const result = await requestPermission();
    setPermission(result);
  };

  return (
    <div className="rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-indigo-50 p-4 mb-6 flex items-center gap-3">
      <div className="w-10 h-10 rounded-lg brand-gradient flex items-center justify-center shrink-0 shadow-md shadow-violet-500/30">
        <Bell className="w-5 h-5 text-white" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-semibold text-zinc-900">
          Active les notifications
        </div>
        <div className="text-xs text-zinc-600">
          Sois prévenu·e dès que le statut d'une de tes demandes change.
        </div>
      </div>
      <button onClick={handleActivate} className="btn btn-primary shrink-0">
        ACTIVER
      </button>
      <button
        onClick={() => setDismissed(true)}
        className="btn-icon shrink-0"
        title="Masquer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
