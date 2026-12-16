// Affiche l'estimation de prix calculée à partir du volume STL.
// L'estimation est purement indicative — on l'affiche en lecture seule.

import { Euro, Clock, Weight, Info } from 'lucide-react';
import { formatEuros } from '../../lib/utils';
import PreviousPrice from './PreviousPrice';

export default function PriceEstimator({ estimate, format }) {
  if (!estimate) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 p-4 text-sm text-zinc-500 flex items-start gap-2">
        <Info className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <div className="font-medium text-zinc-700">Aucune estimation disponible</div>
          <div className="text-xs mt-0.5">Renseigne le poids et la durée du modèle (visibles sur sa page), ou joins un fichier STL, 3MF ou G-code.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50 p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="text-sm font-medium text-violet-800">
          Estimation indicative
        </div>
        {format && (
          <div className="text-xs text-zinc-500">
            {format === '3mf' ? '3MF' : format === 'gcode' ? 'G-code' : `STL ${format}`}
          </div>
        )}
      </div>

      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 text-3xl font-bold text-zinc-900 font-mono">
        <PreviousPrice price={estimate} className="text-base font-medium" />
        ≈ {formatEuros(estimate.total)}
      </div>
      {estimate.promotion && (
        <p className="mb-3 text-sm font-medium text-violet-900">
          {estimate.promotion.label} · {formatEuros(estimate.promotion.discount)} d’économie
        </p>
      )}

      <div className="grid grid-cols-3 gap-2 text-xs">
        <Metric icon={Weight} label="Poids" value={`${estimate.grams.toFixed(0)} g`} />
        <Metric icon={Clock} label="Durée" value={`${estimate.hours.toFixed(1)} h`} />
        <Metric icon={Euro} label="Filament" value={formatEuros(estimate.filamentCost)} />
      </div>

      <div className="mt-3 pt-3 border-t border-violet-200/60 text-xs text-zinc-500 leading-snug">
        {estimate.source === 'gcode'
          ? 'Calcul basé sur le temps et le poids réels du G-code, et les tarifs configurés par le propriétaire. Le prix final peut varier (supports, échecs).'
          : estimate.source === 'manual'
          ? 'Calcul basé sur le poids et la durée que tu as indiqués, et les tarifs configurés par le propriétaire. Le prix final est confirmé par le propriétaire.'
          : 'Calcul basé sur le volume du modèle, un remplissage moyen et les tarifs configurés par le propriétaire. Le prix final peut varier.'}
      </div>
    </div>
  );
}

function Metric({ icon: Icon, label, value }) {
  return (
    <div className="bg-white/70 rounded-lg p-2 border border-violet-100">
      <div className="flex items-center gap-1 text-zinc-500 mb-0.5">
        <Icon className="w-3 h-3" aria-hidden="true" />
        <span className="text-xs font-medium">{label}</span>
      </div>
      <div className="font-mono font-semibold text-zinc-900 text-sm">{value}</div>
    </div>
  );
}
