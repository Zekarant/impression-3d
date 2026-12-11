import { formatDuration, formatEuros } from '../../lib/utils';
import { materialName } from '../../constants/materials';

export default function QuoteDetails({ quote, title, children, gcode = quote?.gcode, live = false }) {
  const breakdown = quote?.breakdown;
  const weight = Number.isFinite(quote?.grams) && quote.grams > 0
    ? `${quote.grams.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} g`
    : null;
  const duration = Number.isFinite(quote?.hours) && quote.hours > 0 ? formatDuration(quote.hours * 3600000) : null;

  return (
    <div className="atelier-quote">
      <div aria-live={live ? 'polite' : undefined}>
        <div className="atelier-quote-total">
          <div className="font-semibold">{title}</div>
          <div className="font-mono text-2xl sm:text-3xl font-semibold">
            {quote?.total === 0 ? 'Gratuit' : formatEuros(quote?.total)}
          </div>
        </div>
        {breakdown ? (
          <dl className="atelier-quote-lines">
            {breakdown.filaments?.length ? breakdown.filaments.map((row, i) => (
              <PriceLine key={i} label={
                <span className="flex items-center gap-1.5">
                  {row.hex && <span aria-hidden="true" className="size-3 shrink-0 rounded-full ring-1 ring-zinc-300" style={{ backgroundColor: row.hex }} />}
                  <span className="break-words [overflow-wrap:anywhere]">
                    {[row.label, materialName(row.material), `${row.grams.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} g`].filter(Boolean).join(' · ')}
                  </span>
                </span>
              } value={row.cost} />
            )) : weight && <PriceLine label={`Filament · ${weight}`} value={breakdown.filamentCost} />}
            {duration && <PriceLine label={`Temps machine · ${duration}`} value={breakdown.machineCost} />}
            {quote.promotion && <PriceLine label={quote.promotion.label} value={-quote.promotion.discount} />}
            {breakdown.adjustment !== 0 && (
              <PriceLine label="Ajustement du propriétaire" value={breakdown.adjustment} signed />
            )}
          </dl>
        ) : quote && (
          <p className="text-sm text-stone-600 mt-2">
            {[weight && `Filament · ${weight}`, duration && `Temps machine · ${duration}`].filter(Boolean).join(' / ') || 'Montant fixé par le propriétaire.'}
          </p>
        )}
        {!breakdown && quote?.promotion && <dl className="atelier-quote-lines">
          <PriceLine label="Forfait avant remise" value={quote.promotion.originalTotal} />
          <PriceLine label={quote.promotion.label} value={-quote.promotion.discount} />
        </dl>}
      </div>
      {gcode && <GcodeDetails detail={gcode} hideFilaments={Boolean(breakdown?.filaments?.length)} />}
      {children}
    </div>
  );
}

function GcodeDetails({ detail, hideFilaments }) {
  const { perFilament, filamentColors, grams, purgeGrams, purgeEstimated } = detail;
  const filaments = hideFilaments ? [] : Array.isArray(perFilament) ? perFilament : filamentColors?.length === 1 ? [grams] : [];
  const formatWeight = (weight) => `${weight.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} g`;
  const showPurge = Number.isFinite(purgeGrams);
  if (!filaments.some(weight => weight > 0) && !showPurge) return null;

  return (
    <div className="mt-3 pt-2 border-t border-stone-200 text-sm">
      <p className="font-semibold">Détail du G-code</p>
      <dl className="atelier-quote-lines">
        {filaments.map((weight, index) => {
          if (!Number.isFinite(weight) || weight <= 0) return null;
          const color = filamentColors?.[index];
          return (
            <div key={index}>
              <dt className="flex items-center gap-2">
                {/^#[0-9a-f]{6}$/i.test(color) && (
                  <span className="inline-block w-3.5 h-3.5 rounded ring-1 ring-stone-300"
                    style={{ backgroundColor: color }} title={color} />
                )}
                Filament {index + 1}
              </dt>
              <dd className="font-mono">{formatWeight(weight)}</dd>
            </div>
          );
        })}
        {showPurge && <div>
          <dt>{purgeEstimated ? 'Purge estimée' : 'Purge indiquée par le slicer'}</dt>
          <dd className="font-mono">{formatWeight(purgeGrams)}</dd>
        </div>}
      </dl>
    </div>
  );
}

function PriceLine({ label, value, signed }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="font-mono">{signed && value > 0 ? '+' : ''}{formatEuros(value)}</dd>
    </div>
  );
}
