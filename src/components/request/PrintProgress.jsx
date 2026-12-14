// Barre de progression d'une impression en cours.
// Estime l'avancement à partir de l'heure de départ (printStartedAt) et de la
// durée estimée (estimate.hours, sinon durée par défaut). Se rafraîchit chaque
// minute. Les mesures de la K2 sont affichées séparément dans l’administration.

import { useEffect, useState } from 'react';
import { Loader } from 'lucide-react';
import { itemHours } from '../../lib/schedule';
import { formatDuration } from '../../lib/utils';

export default function PrintProgress({ req, showEstimateLabel = false, timeOnly = false }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  if (req.status !== 'printing') return null;

  const hours = req.durationHours ?? req.estimate?.hours;
  const hasEstimate = typeof hours === 'number' && hours > 0;
  const totalMs = itemHours(req) * 3600000;
  const start = req.printStartedAt || now;
  const elapsed = Math.max(0, now - start);
  const pct = Math.min(100, Math.round((elapsed / totalMs) * 100));
  const remainingMs = Math.max(0, totalMs - elapsed);

  if (timeOnly) {
    return (
      <p className="mt-1 text-xs text-stone-600">
        {remainingMs > 0 ? `Temps estimé restant ≈ ${formatDuration(remainingMs)}` : 'Durée estimée écoulée'}
        {!hasEstimate && ' (estimation par défaut)'}
      </p>
    );
  }

  return (
    <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-3 mt-2">
      <div className="flex items-center justify-between mb-1.5">
        <div className="text-[10px] font-mono tracking-widest text-indigo-700 font-semibold inline-flex items-center gap-1.5">
          <Loader className="w-3 h-3 spin-slow" /> {showEstimateLabel ? 'PROGRESSION ESTIMÉE' : 'IMPRESSION EN COURS'}
        </div>
        <div className="font-mono text-xs text-indigo-700 font-semibold">{pct}%</div>
      </div>
      <div className="h-2 rounded-full bg-indigo-100 overflow-hidden">
        <div
          className="h-full bg-indigo-500 transition-all duration-700"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-1.5 text-[11px] text-zinc-600 font-mono">
        {pct >= 100
          ? 'Bientôt terminé…'
          : `≈ ${formatDuration(remainingMs)} restantes`}
        {!hasEstimate && <span className="text-zinc-400"> (durée estimée par défaut)</span>}
      </div>
    </div>
  );
}
