import { useEffect, useRef, useState } from 'react';
import { Radio } from 'lucide-react';
import { hasLiveProgress } from '../../lib/moonraker';
import { monitorPrinter } from '../../lib/printer-monitor';
import WebcamPanel from './WebcamPanel';

const LABELS = {
  connecting: 'Connexion au relais…',
  standby: 'Au repos',
  printing: 'Impression en cours',
  paused: 'Impression en pause',
  complete: 'Dernière impression terminée',
  cancelled: 'Impression annulée sur la K2',
  error: 'Erreur signalée par la K2',
  'bridge-offline': 'Relais local inaccessible',
  'moonraker-offline': 'K2 hors ligne',
  'moonraker-auth': 'Moonraker demande une clé API',
  'moonraker-invalid': 'Progression indisponible sur Moonraker',
  'not-ready': 'La K2 n’est pas prête',
};

// Le suivi reste actif quand on change d’onglet de l’admin ou qu’on recharge la page.
const TRACKING_KEY = 'k2-monitor';
const rememberTracking = on => {
  try {
    if (on) localStorage.setItem(TRACKING_KEY, 'on');
    else localStorage.removeItem(TRACKING_KEY);
  } catch {
    // Stockage indisponible : le suivi reste valable pour cet affichage.
  }
};
const wasTracking = () => {
  try { return localStorage.getItem(TRACKING_KEY) === 'on'; } catch { return false; }
};

const UNAVAILABLE = ['bridge-offline', 'moonraker-offline', 'moonraker-auth', 'moonraker-invalid', 'not-ready'];

export default function PrinterMonitor() {
  const [status, setStatus] = useState(() => (wasTracking() ? { state: 'connecting' } : null));
  const stop = useRef(null);

  const start = () => {
    stop.current?.();
    rememberTracking(true);
    setStatus({ state: 'connecting' });
    stop.current = monitorPrinter(setStatus);
  };
  const disconnect = () => {
    stop.current?.();
    stop.current = null;
    rememberTracking(false);
    setStatus(null);
  };

  useEffect(() => {
    if (wasTracking()) stop.current = monitorPrinter(setStatus);
    return () => {
      stop.current?.();
      stop.current = null;
    };
  }, []);
  const live = hasLiveProgress(status);
  const unavailable = UNAVAILABLE.includes(status?.state);
  const running = status?.state === 'printing' || status?.state === 'paused';

  return (
    <section className="card mb-4 p-4" aria-labelledby="k2-monitor-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="k2-monitor-title" className="flex items-center gap-2 font-semibold text-zinc-900">
            <Radio size={17} className="text-violet-700" aria-hidden="true" /> Suivi de la K2
          </h3>
          <p role="status" className="mt-1 text-sm text-zinc-600">
            {status ? LABELS[status.state] : 'Le relais local permet de lire la progression de l’imprimante.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!status && <button type="button" className="btn btn-secondary" onClick={start}>Activer le suivi</button>}
          {unavailable && <button type="button" className="btn btn-secondary" onClick={start}>Réessayer</button>}
          {status && <button type="button" className="btn btn-ghost" onClick={disconnect}>Arrêter le suivi</button>}
        </div>
      </div>

      {status?.filename && status.state !== 'standby' && (
        <p className="mt-2 text-sm text-zinc-700 [overflow-wrap:anywhere]">{status.filename}</p>
      )}
      {live && (
        <div className="mt-3 rounded-xl bg-violet-50 p-3 text-violet-950">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
            <span className="text-sm font-semibold">Progression réelle · Moonraker</span>
            <span className="font-mono font-semibold">{status.progress} %</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-violet-200" role="progressbar"
            aria-label="Progression réelle de la K2" aria-valuenow={status.progress}>
            <div className="h-full rounded-full bg-violet-700 transition-[width] motion-reduce:transition-none"
              style={{ width: `${status.progress}%` }} />
          </div>
        </div>
      )}
      {(unavailable || (running && !live)) && (
        <p className="mt-2 text-sm text-zinc-600">L’estimation reste disponible sur les demandes en cours.</p>
      )}
      {(!status || status.state === 'bridge-offline') && (
        <details className="mt-2 text-sm text-zinc-600">
          <summary className="cursor-pointer font-medium text-violet-800">Connecter le relais local</summary>
          <p className="mt-2">Sur l’ordinateur qui affiche l’admin, lance le relais depuis le dossier du projet avec l’adresse locale de la K2.</p>
          <code className="mt-2 block break-all rounded-lg bg-zinc-100 p-2">npm run printer:bridge -- http://ADRESSE-DE-LA-K2:4408</code>
          <p className="mt-2">Si le navigateur le demande, autorise l’accès local pour ce site.</p>
        </details>
      )}
      <WebcamPanel />
    </section>
  );
}
