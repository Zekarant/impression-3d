export function localDay(timestamp) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function dateRange(from, to) {
  const active = Boolean(from || to);
  const invalid = Boolean(from && to && from > to);
  const includes = day => !invalid && (!active || Boolean(day && (!from || day >= from) && (!to || day <= to)));
  return { active, invalid, includes };
}
