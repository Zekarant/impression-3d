import { Pause } from 'lucide-react';

const resumeFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' });

export default function QueuePauseNotice({ pausedUntil }) {
  if (!pausedUntil) return null;

  return (
    <p className="flex items-start gap-2 rounded-lg bg-[var(--brand-soft)] p-3 text-sm text-stone-800">
      <Pause size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
      <span>Prochaines impressions en pause jusqu’au{' '}
        <time dateTime={new Date(pausedUntil).toISOString()}>{resumeFormat.format(pausedUntil)}</time>.
      </span>
    </p>
  );
}
