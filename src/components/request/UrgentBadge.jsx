import { Flag } from 'lucide-react';
import { isActive } from '../../constants/statuses';

export default function UrgentBadge({ entry }) {
  if (entry.urgent !== true || !isActive(entry.status)) return null;

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
      <Flag size={12} aria-hidden="true" />
      Urgente
    </span>
  );
}
