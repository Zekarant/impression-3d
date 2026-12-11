import { formatEuros } from '../../lib/utils';
import { quoteGcodeLines, quoteMeasures, quotePriceLines } from '../../lib/quote-details';
import PreviousPrice from '../forms/PreviousPrice';

export default function QuoteDetails({ quote, title, children, gcode = quote?.gcode, live = false }) {
  const breakdown = quote?.breakdown;
  const { weight, duration } = quoteMeasures(quote);
  const lines = quotePriceLines(quote);

  return (
    <div className="atelier-quote">
      <div aria-live={live ? 'polite' : undefined}>
        <div className="atelier-quote-total">
          <div className="font-semibold">{title}</div>
          <div className="flex flex-wrap items-baseline justify-end gap-x-2 font-mono text-2xl sm:text-3xl font-semibold">
            <PreviousPrice price={quote} className="text-sm font-medium sm:text-base" />
            {quote?.total === 0 ? 'Gratuit' : formatEuros(quote?.total)}
          </div>
        </div>
        {!breakdown && quote && (
          <p className="text-sm text-stone-600 mt-2">
            {[weight && `Filament · ${weight}`, duration && `Temps machine · ${duration}`].filter(Boolean).join(' / ') || 'Montant fixé par le propriétaire.'}
          </p>
        )}
        {!!lines.length && <dl className="atelier-quote-lines">
          {lines.map(({ label, amount, hex, signed }, i) => (
            <QuoteLine key={i} label={label} hex={hex} value={`${signed && amount > 0 ? '+' : ''}${formatEuros(amount)}`} />
          ))}
        </dl>}
      </div>
      {gcode && <GcodeDetails detail={gcode} hideFilaments={Boolean(breakdown?.filaments?.length)} />}
      {children}
    </div>
  );
}

function GcodeDetails({ detail, hideFilaments }) {
  const lines = quoteGcodeLines(detail, hideFilaments);
  if (!lines.length) return null;

  return (
    <div className="mt-3 pt-2 border-t border-stone-200 text-sm">
      <p className="font-semibold">Détail du G-code</p>
      <dl className="atelier-quote-lines">
        {lines.map((line, i) => <QuoteLine key={i} {...line} />)}
      </dl>
    </div>
  );
}

function QuoteLine({ label, value, hex }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5">
        {hex && <span aria-hidden="true" className="size-3 shrink-0 rounded-full ring-1 ring-zinc-300" style={{ backgroundColor: hex }} />}
        <span className="[overflow-wrap:anywhere]">{label}</span>
      </dt>
      <dd className="font-mono">{value}</dd>
    </div>
  );
}
