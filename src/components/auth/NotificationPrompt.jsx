// Préférence push par appareil, avec repli sur les notifications du site ouvert.

import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { isSupported, getPermission, requestPermission } from '../../lib/notifications';
import { activateWebPush, deactivateWebPush, hasWebPush, supportsWebPush } from '../../lib/web-push';

export default function NotificationPrompt({ uid }) {
  if (supportsWebPush()) return <PushPrompt key={uid} uid={uid} />;
  return <BrowserPrompt />;
}

function PushPrompt({ uid }) {
  const [registration, setRegistration] = useState(null);
  const [enabled, setEnabled] = useState(() => hasWebPush(uid));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    navigator.serviceWorker.ready.then(async worker => {
      try {
        const subscription = await worker.pushManager.getSubscription();
        if (active) {
          setRegistration(worker);
          setEnabled(Boolean(subscription) && hasWebPush(uid));
          if (!subscription && hasWebPush(uid)) await deactivateWebPush(uid, worker);
        }
      } catch {
        if (active) setMessage('Les notifications sont indisponibles sur cet appareil.');
      }
    });
    return () => { active = false; };
  }, [uid]);

  const toggle = async () => {
    setSaving(true);
    setMessage('');
    try {
      if (enabled) await deactivateWebPush(uid, registration);
      else await activateWebPush(uid, registration);
      setEnabled(!enabled);
    } catch {
      setMessage(getPermission() === 'denied'
        ? 'Autorise les notifications dans les réglages de ton appareil, puis réessaie.'
        : 'Impossible de modifier les notifications. Réessaie.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label="Notifications des demandes" className="mb-6 rounded-xl border border-violet-200 bg-violet-50 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Bell size={20} className="text-violet-700" aria-hidden="true" />
        <div className="min-w-[12rem] flex-1">
          <p className="text-sm font-semibold">Notifications sur cet appareil</p>
          <p className="text-sm text-stone-700" aria-live="polite">
            {enabled ? 'Activées pour les devis et les pièces prêtes.' : 'Reçois tes devis et sois prévenu quand ta pièce est prête.'}
          </p>
        </div>
        <button type="button" disabled={!registration || saving} className="btn btn-secondary" onClick={toggle}>
          {saving ? 'Enregistrement…' : enabled ? 'Désactiver' : 'Activer'}
        </button>
      </div>
      {message && <p role="alert" className="mt-2 text-sm text-rose-700">{message}</p>}
    </section>
  );
}

function BrowserPrompt() {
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
