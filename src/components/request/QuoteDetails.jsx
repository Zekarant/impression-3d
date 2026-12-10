import { formatDuration, formatEuros } from '../../lib/utils';

export default function QuoteDetails({ quote, title, children, live = false }) {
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
            {weight && <PriceLine label={`Filament · ${weight}`} value={breakdown.filamentCost} />}
            {duration && <PriceLine label={`Temps machine · ${duration}`} value={breakdown.machineCost} />}
            {breakdown.adjustment !== 0 && (
              <PriceLine label="Ajustement du propriétaire" value={breakdown.adjustment} signed />
            )}
          </dl>
        ) : quote && (
          <p className="text-sm text-stone-600 mt-2">
            {[weight && `Filament · ${weight}`, duration && `Temps machine · ${duration}`].filter(Boolean).join(' / ') || 'Montant fixé par le propriétaire.'}
          </p>
        )}
      </div>
      {children}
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
