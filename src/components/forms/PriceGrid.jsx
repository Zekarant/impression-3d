// Grille tarifaire publique : visible sur l'onglet « Nouvelle demande » même
// sans être connecté, et même si l'on ne joint aucun fichier (la plupart des
// demandes arrivent avec un simple lien). Les tarifs sont ceux réglés par le
// propriétaire, marge incluse : ce qui est affiché est ce qui est appliqué.

import { Euro, Scale, Clock } from 'lucide-react';
import { priceGrid, DEFAULT_PRICING } from '../../lib/pricing';
import { formatEuros } from '../../lib/utils';

export default function PriceGrid({ pricing }) {
  const grid = priceGrid(pricing || DEFAULT_PRICING);

  return (
    <div className="card p-5 mb-6">
      <div className="flex items-center gap-2 mb-1">
        <Euro className="w-4 h-4 text-violet-600" />
        <h3 className="text-sm font-mono tracking-wider text-zinc-700">GRILLE TARIFAIRE</h3>
      </div>
      <p className="text-sm text-zinc-500 mb-4">
        Le prix dépend de la matière utilisée et du temps d'impression. Tu peux le calculer
        toi-même avec le poids et la durée indiqués sur la page du modèle (MakerWorld, Printables…)
        ou dans ton slicer.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <Rate icon={Scale} label="Filament" value={`${formatEuros(grid.perKg)} / kg`}
              detail={`soit ${formatEuros(grid.perKg / 100)} pour 10 g`} />
        <Rate icon={Clock} label="Machine" value={`${formatEuros(grid.perHour)} / heure`}
              detail="électricité et usure de la machine" />
      </div>

      <div className="text-[10px] font-mono tracking-widest text-zinc-500 mb-2">EXEMPLES</div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[10px] font-mono tracking-wider text-zinc-400">
              <th className="font-normal pb-1">PIÈCE</th>
              <th className="font-normal pb-1 text-right whitespace-nowrap">POIDS</th>
              <th className="font-normal pb-1 text-right whitespace-nowrap">DURÉE</th>
              <th className="font-normal pb-1 text-right whitespace-nowrap">PRIX</th>
            </tr>
          </thead>
          <tbody>
            {grid.examples.map((e) => (
              <tr key={e.label} className="border-t border-zinc-100">
                <td className="py-2 pr-2">
                  <div className="text-zinc-900">{e.label}</div>
                  <div className="text-xs text-zinc-400">{e.hint}</div>
                </td>
                <td className="py-2 text-right font-mono text-zinc-600 whitespace-nowrap">{e.grams} g</td>
                <td className="py-2 text-right font-mono text-zinc-600 whitespace-nowrap">{e.hours} h</td>
                <td className="py-2 text-right font-mono font-semibold text-violet-700 whitespace-nowrap">
                  ≈ {formatEuros(e.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-[11px] text-zinc-500 leading-snug">
        Prix = poids × tarif filament + durée × tarif machine. Indicatif : supports, essais ou
        multi-couleurs peuvent le faire varier. Le prix final est confirmé par le propriétaire.
      </p>
    </div>
  );
}

function Rate({ icon: Icon, label, value, detail }) {
  return (
    <div className="rounded-xl border border-violet-100 bg-gradient-to-br from-violet-50 to-indigo-50 px-4 py-3">
      <div className="flex items-center gap-1.5 text-[10px] font-mono tracking-[0.2em] uppercase text-violet-700 mb-1">
        <Icon className="w-3 h-3" /> {label}
      </div>
      <div className="text-lg font-bold font-mono text-zinc-900">{value}</div>
      <div className="text-[11px] text-zinc-500">{detail}</div>
    </div>
  );
}
