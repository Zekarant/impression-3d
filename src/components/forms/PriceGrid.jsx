import { useState } from 'react';
import { Clock, Scale } from 'lucide-react';
import { MATERIALS, DEFAULT_MATERIAL, materialName } from '../../constants/materials';
import { priceGrid } from '../../lib/pricing';
import { formatEuros } from '../../lib/utils';
import { MAX_REQUEST_QUANTITY } from '../../lib/request-edits';
import PreviousPrice from './PreviousPrice';

export default function PriceGrid({ pricing, offersByQuantity }) {
  const [material, setMaterial] = useState(DEFAULT_MATERIAL);
  const [quantity, setQuantity] = useState('1');
  const count = offersByQuantity ? Math.min(MAX_REQUEST_QUANTITY, Math.max(1, Math.floor(Number(quantity)))) || 1 : 1;
  const { filamentPrice, machinePrice, examples } = priceGrid(pricing, material, count);
  const hasRateDiscount = Boolean(filamentPrice.promotion || machinePrice.promotion);

  return (
    <section className="space-y-6" aria-label="Grille tarifaire">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-32 flex-col gap-1.5 text-sm font-semibold">
          Matériau
          <select className="field" value={material} onChange={(e) => setMaterial(e.target.value)}>
            {Object.entries(MATERIALS).map(([key, { name }]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        {offersByQuantity && (
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Nombre d’exemplaires
            <input type="number" min="1" max={MAX_REQUEST_QUANTITY} step="1" inputMode="numeric"
              className="field" value={quantity} onChange={event => setQuantity(event.target.value)}
              onBlur={() => setQuantity(String(count))} />
          </label>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Rate icon={Scale} label={`Filament ${materialName(material)}`} price={filamentPrice} unit="/ kg"
              detail={`Soit ${formatEuros(filamentPrice.total / 100)} pour 10 g de filament.`} />
        <Rate icon={Clock} label="Temps machine" price={machinePrice} unit="/ h"
              detail="Couvre l’électricité et l’usure de la machine." />
      </div>
      {hasRateDiscount && (
        <p className="text-sm text-violet-900">
          Tarifs indicatifs après remise{offersByQuantity ? ` pour ${count} exemplaire${count > 1 ? 's' : ''}` : ''}.
          La remise est calculée sur le total du devis.
        </p>
      )}
      <div className="atelier-rate-table">
        <h2 className="atelier-display text-3xl font-semibold" id="pricing-examples">Exemples de prix</h2>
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
                  <td className={`whitespace-nowrap font-semibold text-[var(--brand-solid)] ${promotion ? 'bg-violet-50' : ''}`}>
                    <PreviousPrice price={{ total, promotion }} className="block text-xs font-normal" />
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

function Rate({ icon: Icon, label, price, unit, detail }) {
  return (
    <div className="atelier-rate">
      <span className="atelier-icon"><Icon size={20} aria-hidden="true" /></span>
      <div>
        <h2 className="atelier-display text-xl font-semibold">{label}</h2>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 font-mono">
          <PreviousPrice price={price} className="text-base font-medium" />
          <strong className={`whitespace-nowrap text-3xl font-semibold ${price.promotion ? 'text-violet-800' : ''}`}>{formatEuros(price.total)}</strong>
          <span className="text-sm text-stone-600">{unit}</span>
        </p>
        <p className="mt-2 text-sm text-stone-600">{detail}</p>
      </div>
    </div>
  );
}
