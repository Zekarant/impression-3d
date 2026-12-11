import { formatEuros } from '../../lib/utils';

export default function PreviousPrice({ price, className = '' }) {
  const previous = price?.promotion?.originalTotal;
  if (!Number.isFinite(previous) || !Number.isFinite(price?.total) || previous <= price.total) return null;
  return <s className={`whitespace-nowrap text-stone-600 ${className}`}>
    <span className="sr-only">Avant remise </span>{formatEuros(previous)}
  </s>;
}
