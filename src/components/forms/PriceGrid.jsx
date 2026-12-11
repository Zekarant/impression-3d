import { useState } from 'react';
import { Clock, Scale } from 'lucide-react';
import { MATERIALS, DEFAULT_MATERIAL, materialName } from '../../constants/materials';
import { priceGrid } from '../../lib/pricing';
import { formatEuros } from '../../lib/utils';

export default function PriceGrid({ pricing }) {
  const [material, setMaterial] = useState(DEFAULT_MATERIAL);
  const { perKg, perHour, examples } = priceGrid(pricing, material);

  return (
    <section className="space-y-6" aria-label="Grille tarifaire">
      <label className="flex flex-col gap-1.5 max-w-xs font-semibold text-sm">
        Matériau
        <select className="field" value={material} onChange={(e) => setMaterial(e.target.value)}>
          {Object.entries(MATERIALS).map(([key, { name }]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Rate icon={Scale} label={`Filament ${materialName(material)}`} value={formatEuros(perKg)} unit="/ kg"
              detail={`Soit ${formatEuros(perKg / 100)} pour 10 g de filament.`} />
        <Rate icon={Clock} label="Temps machine" value={formatEuros(perHour)} unit="/ h"
              detail="Couvre l’électricité et l’usure de la machine." />
      </div>
      <div className="atelier-rate-table">
        <h2 className="atelier-display text-3xl font-bold" id="pricing-examples">Exemples de prix</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" aria-labelledby="pricing-examples">
            <thead>
              <tr className="text-right font-mono text-xs text-stone-600">
                <th scope="col" className="text-left">Pièce</th>
                <th scope="col">Poids</th>
                <th scope="col">Durée</th>
                <th scope="col">Estimation</th>
              </tr>
            </thead>
            <tbody>
              {examples.map(({ label, hint, grams, hours, total, promotion }) => (
                <tr key={label}>
                  <th scope="row" className="text-left font-semibold">{label}<span className="block font-normal text-xs text-stone-600">{hint}</span></th>
                  <td>{grams} g</td>
                  <td>{hours} h</td>
                  <td className="font-semibold text-[var(--brand-solid)]">
                    {promotion && <s className="block text-xs font-normal text-stone-600">{formatEuros(promotion.originalTotal)}</s>}
                    {formatEuros(total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-stone-600">Poids × tarif filament + durée × tarif machine. Les supports, les essais et les changements de couleur peuvent faire varier ces estimations.</p>
      </div>
    </section>
  );
}

function Rate({ icon: Icon, label, value, unit, detail }) {
  return (
    <div className="atelier-rate">
      <span className="atelier-icon"><Icon size={20} aria-hidden="true" /></span>
      <div>
        <h2 className="atelier-display text-xl font-bold">{label}</h2>
        <p className="mt-1 font-mono text-3xl font-semibold">{value} <span className="text-sm text-stone-600">{unit}</span></p>
        <p className="mt-2 text-sm text-stone-600">{detail}</p>
      </div>
    </div>
  );
}
