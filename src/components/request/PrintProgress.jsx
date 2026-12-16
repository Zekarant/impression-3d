// Barre de progression d'une impression en cours.
// Estime l'avancement à partir de l'heure de départ (printStartedAt) et de la
// durée estimée (estimate.hours, sinon durée par défaut). Se rafraîchit chaque
// minute. Les mesures de la K2 sont affichées séparément dans l’administration.

import { printEstimate } from '../../lib/quote-order';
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

  const hours = req.durationHours ?? printEstimate(req)?.hours;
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
    <div className="rounded-lg border border-violet-200 bg-violet-50/60 p-3 mt-2">
      <div className="flex items-center justify-between mb-1.5">
        <div className="text-sm font-medium text-violet-800 inline-flex items-center gap-1.5">
          <Loader className="w-3 h-3 spin-slow" aria-hidden="true" /> {showEstimateLabel ? 'Progression estimée' : 'Impression en cours'}
        </div>
        <div className="font-mono text-xs text-violet-700 font-semibold">{pct}%</div>
      </div>
      <div className="h-2 rounded-full bg-violet-100 overflow-hidden">
        <div
          className="h-full bg-violet-600 transition-all duration-700"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-1.5 text-xs text-zinc-600 tabular-nums">
        {pct >= 100
          ? 'Bientôt terminé…'
          : `≈ ${formatDuration(remainingMs)} restantes`}
        {!hasEstimate && <span className="text-zinc-400"> (durée estimée par défaut)</span>}
      </div>
    </div>
  );
}
