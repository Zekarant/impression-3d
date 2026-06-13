export const uid = () =>
  'req_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const formatDate = (ts, opts = { day: '2-digit', month: 'short' }) =>
  new Date(ts).toLocaleDateString('fr-FR', opts);

export const formatDateTime = (ts) =>
  new Date(ts).toLocaleDateString('fr-FR', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  });

export const formatEuros = (n) => {
  if (typeof n !== 'number' || !isFinite(n)) return '—';
  return n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });
};

export const formatGrams = (n) => {
  if (typeof n !== 'number' || !isFinite(n)) return '—';
  return `${n.toFixed(1)} g`;
};

export const cls = (...parts) => parts.filter(Boolean).join(' ');

// Formate une durée en millisecondes : "2 h 15", "45 min", "< 1 min".
export const formatDuration = (ms) => {
  if (typeof ms !== 'number' || !isFinite(ms) || ms <= 0) return '< 1 min';
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 1) return '< 1 min';
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
};
