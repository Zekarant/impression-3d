// Statistiques du propriétaire : production (terminées, heures, filament),
// encaissements, délais et activité mensuelle.
// Les totaux portent sur ce qui est connu : sous chaque chiffre, la couverture
// dit sur combien de demandes terminées il repose (beaucoup arrivent avec un
// simple lien, donc sans estimation).

import { useEffect, useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { computeStats } from '../../lib/stats';
import { storage } from '../../lib/storage';
import { localDay } from '../../lib/local-date';
import { formatEuros } from '../../lib/utils';
import Field from '../ui/Field';

const fmtNum = (n, digits = 0) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: digits });

const fmtGrams = (g) => (g >= 1000 ? `${fmtNum(g / 1000, 2)} kg` : `${fmtNum(g)} g`);

const fmtHours = (h) => {
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${fmtNum(h, 1)} h`;
  return `${fmtNum(h / 24, 1)} j`;
};

export default function AdminStats({ requests }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const filtered = Boolean(from || to);
  const invalid = Boolean(from && to && from > to);
  const [reviews, setReviews] = useState([]);
  useEffect(() => {
    let active = true;
    storage.loadPublicReviewRatings().then(next => { if (active) setReviews(next); },
      error => console.warn('Notes indisponibles pour les statistiques :', error));
    return () => { active = false; };
  }, []);
  const s = useMemo(() => computeStats(requests, undefined, { from, to, reviews }), [requests, from, to, reviews]);
  const { coverage: c, totals: t } = s;

  const hint = (known, total, measured) => {
    if (total === 0) return 'Aucune demande terminée';
    const base = `${known} / ${total} demande${total === 1 ? ' renseignée' : 's renseignées'}`;
    return known > 0 ? `${base} · ${measured} mesurée${measured !== 1 ? 's' : ''}` : base;
  };
  const failureHint = value => value ? ` · dont ${value} en échec` : '';
  const selectCurrentMonth = () => {
    const today = localDay(Date.now());
    setFrom(`${today.slice(0, 7)}-01`);
    setTo(today);
  };

  return (
    <section className="mt-8 border-t border-zinc-200 pt-6" aria-labelledby="admin-stats-title">
      <div className="flex items-center gap-2 mb-4">
        <BarChart3 className="w-4 h-4 text-zinc-500" aria-hidden="true" />
        <h3 id="admin-stats-title" className="text-sm font-mono tracking-wider text-zinc-700">STATISTIQUES</h3>
      </div>

      <div className="card mb-4 space-y-3 p-4">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Période des statistiques</legend>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Du" htmlFor="stats-from" className="min-w-[7.5rem] flex-1 sm:flex-none">
              <input id="stats-from" type="date" className="field" value={from}
                aria-invalid={invalid || undefined} aria-describedby="stats-period"
                onChange={event => setFrom(event.target.value)} />
            </Field>
            <Field label="Au" htmlFor="stats-to" className="min-w-[7.5rem] flex-1 sm:flex-none">
              <input id="stats-to" type="date" className="field" value={to}
                aria-invalid={invalid || undefined} aria-describedby="stats-period"
                onChange={event => setTo(event.target.value)} />
            </Field>
            <button type="button" className="btn btn-ghost min-h-11" onClick={selectCurrentMonth}>Ce mois</button>
            {filtered && <button type="button" className="btn btn-ghost min-h-11"
              onClick={() => { setFrom(''); setTo(''); }}>Toutes les dates</button>}
          </div>
        </fieldset>
        <p id="stats-period" className="text-sm text-zinc-600">
          Dates incluses. La production est comptée à la fin de chaque impression et les encaissements à la date du paiement.
          {filtered && ' Pour les anciennes impressions sans date de fin, la date de la demande est utilisée.'}
        </p>
      </div>

      {invalid ? (
        <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">La date de début doit précéder ou être égale à la date de fin.</p>
      ) : <>
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Heures d’impression" value={`${fmtNum(s.hours, 1)} h`}
            hint={hint(c.hours, c.done, c.hoursMeasured) + failureHint(s.failedHours && fmtHours(s.failedHours))} />
          <Tile label="Filament consommé" value={fmtGrams(s.grams)}
            hint={hint(c.grams, c.done, c.gramsMeasured) + failureHint(s.failedGrams && fmtGrams(s.failedGrams))} />
          <Tile label="Montants encaissés" value={formatEuros(s.paidRevenue)}
            hint={`${c.payments} paiement${c.payments !== 1 ? 's' : ''}${filtered && c.undatedPayments ? ' · paiements sans date exclus' : ''}`} />
          <Tile label="Délai moyen de traitement"
            value={s.avgLeadTimeHours === null ? '—' : fmtHours(s.avgLeadTimeHours)}
            hint={s.avgLeadTimeHours === null ? 'Aucune fin datée sur la période' : `De la demande à la fin · ${c.leadTime} demande${c.leadTime !== 1 ? 's' : ''}`} />
        </div>
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Tile label="Impressions terminées" value={fmtNum(t.completed)}
            hint={`${fmtNum(t.requests)} demande${t.requests !== 1 ? 's' : ''} reçue${t.requests !== 1 ? 's' : ''}`} />
          <Tile label="Taux d’acceptation"
            value={t.acceptanceRate === null ? '—' : `${Math.round(t.acceptanceRate * 100)} %`}
            hint={`${t.rejected} refusée${t.rejected !== 1 ? 's' : ''} · ${t.cancelled} annulée${t.cancelled !== 1 ? 's' : ''}`} />
          <Tile label="Taux d’échec"
            value={s.failureRate === null ? '—' : `${Math.round(s.failureRate * 100)} %`}
            hint={`${s.failures} tentative${s.failures !== 1 ? 's' : ''} échouée${s.failures !== 1 ? 's' : ''}`} />
          <Tile label="Délai de retrait"
            value={s.avgPickupHours === null ? '—' : fmtHours(s.avgPickupHours)}
            hint={s.avgPickupHours === null ? 'Aucun retrait daté' : `De la fin au retrait · ${c.pickup} retrait${c.pickup !== 1 ? 's' : ''}`} />
          <Tile label="Note moyenne"
            value={s.rating ? `${fmtNum(s.rating.average, 1)} / 5` : '—'}
            hint={s.rating ? `${s.rating.count} avis publié${s.rating.count !== 1 ? 's' : ''}` : 'Aucun avis publié sur la période'} />
        </div>
        <p className="mb-4 text-sm text-zinc-600">
          <strong>{formatEuros(s.unpaidRevenue)} à encaisser</strong> pour les impressions terminées {filtered ? 'sur la période' : 'à ce jour'}.
        </p>
        {s.monthly.length > 0 && <MonthlyChart months={s.monthly} />}
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <RankList title="MATÉRIAUX" rows={s.byMaterial} empty="Aucune impression terminée." />
          <RankList title="FILAMENT PAR BOBINE" rows={s.bySpool} by="grams" empty="Aucune consommation pesée." />
          <RankList title="TOP DEMANDEURS" rows={s.topRequesters} empty="Aucune impression terminée." />
        </div>
      </>}
    </section>
  );
}

function Tile({ label, value, hint }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
      <div className="text-[10px] font-mono tracking-[0.2em] uppercase text-zinc-500 mb-1">{label}</div>
      <div className="text-2xl font-bold leading-none font-mono text-zinc-900">{value}</div>
      <div className="mt-1.5 text-[11px] text-zinc-500 leading-snug">{hint}</div>
    </div>
  );
}

// Barres : impressions terminées par mois. Une seule série (une teinte), donc
// ni légende ni dégradé de couleurs ; l'identité vient du titre. Valeur affichée
// sur le mois le plus actif et le mois en cours, les autres au survol / dans le tableau.
const METRICS = {
  count: { tab: 'Impressions', title: 'IMPRESSIONS TERMINÉES PAR MOIS', format: (n) => fmtNum(n), total: (n) => `${fmtNum(n)}` },
  paid: { tab: 'Encaissements', title: 'MONTANTS ENCAISSÉS PAR MOIS', format: (n) => formatEuros(n), total: (n) => formatEuros(n) },
  grams: { tab: 'Filament', title: 'FILAMENT CONSOMMÉ PAR MOIS', format: (n) => fmtGrams(n), total: (n) => fmtGrams(n) },
};

function MonthlyChart({ months }) {
  const [metric, setMetric] = useState('count');
  const { title, format, total: formatTotal } = METRICS[metric];
  const value = (m) => m[metric] || 0;
  const max = Math.max(1, ...months.map(value));
  const peak = months.reduce((best, m, i) => (value(m) > value(months[best]) ? i : best), 0);
  const total = months.reduce((n, m) => n + value(m), 0);
  const CHART_H = 96;

  return (
    <div className="card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-[10px] font-mono tracking-widest text-zinc-500">{title}</div>
        <div role="group" aria-label="Donnée affichée" className="flex gap-1">
          {Object.entries(METRICS).map(([key, { tab }]) => (
            <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}
              className={`rounded-md px-2 py-1 text-xs ${metric === key ? 'bg-violet-700 text-white' : 'text-zinc-600 hover:bg-zinc-100'}`}>
              {tab}
            </button>
          ))}
        </div>
      </div>
      <div className="mb-2 text-[11px] text-zinc-500">{formatTotal(Math.round(total * 100) / 100)} sur {months.length} mois</div>

      <div
        role="img"
        aria-label={`${title.toLowerCase()} : ${months.map((m) => `${m.label} ${m.year} ${format(value(m))}`).join(', ')}`}
        className="relative"
        style={{ height: CHART_H + 22 }}
      >
        {/* Repères discrets (grille recessive) */}
        {[0, 0.5, 1].map((f) => (
          <div key={f} className="absolute left-0 right-0 border-t border-zinc-100"
               style={{ bottom: 22 + f * CHART_H }} />
        ))}
        <div className="absolute inset-x-0 bottom-0 flex items-end gap-2" style={{ height: CHART_H + 22 }}>
          {months.map((m, i) => {
            const h = value(m) === 0 ? 0 : Math.max(4, Math.round((value(m) / max) * (CHART_H - 14)));
            const showValue = value(m) > 0 && (i === peak || i === months.length - 1);
            return (
              <div key={m.key} className="flex-1 flex flex-col items-center justify-end group"
                   style={{ height: '100%' }}
                   title={`${m.label} ${m.year} : ${m.count} impression${m.count > 1 ? 's' : ''}${m.grams ? ` · ${fmtNum(m.grams)} g` : ''}${m.hours ? ` · ${fmtNum(m.hours, 1)} h` : ''}`}>
                <div className="text-[11px] font-mono text-zinc-700 mb-1 h-4 whitespace-nowrap">{showValue ? format(value(m)) : ''}</div>
                <div
                  className="w-full max-w-[44px] bg-violet-600 group-hover:bg-violet-700 transition-colors"
                  style={{ height: h, borderRadius: '4px 4px 0 0' }}
                />
                <div className="text-[11px] text-zinc-500 mt-1 h-4 capitalize">{m.label}</div>
              </div>
            );
          })}
        </div>
      </div>

      <details className="mt-3 text-xs text-zinc-600">
        <summary className="cursor-pointer select-none text-zinc-500 hover:text-zinc-800">Voir le tableau</summary>
        <table className="mt-2 w-full text-left font-mono">
          <thead>
            <tr className="text-[10px] tracking-wider text-zinc-400">
              <th className="font-normal py-1">MOIS</th>
              <th className="font-normal py-1 text-right">IMPRESSIONS</th>
              <th className="font-normal py-1 text-right">FILAMENT</th>
              <th className="font-normal py-1 text-right">HEURES</th>
              <th className="font-normal py-1 text-right">ENCAISSÉ</th>
              <th className="font-normal py-1 text-right">NOTE</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.key} className="border-t border-zinc-100">
                <td className="py-1 capitalize">{m.label} {m.year}</td>
                <td className="py-1 text-right">{m.count}</td>
                <td className="py-1 text-right">{m.grams ? fmtGrams(m.grams) : '—'}</td>
                <td className="py-1 text-right">{m.hours ? fmtHours(m.hours) : '—'}</td>
                <td className="py-1 text-right">{m.paid ? formatEuros(m.paid) : '—'}</td>
                <td className="py-1 text-right">{m.rating === null ? '—' : `${fmtNum(m.rating, 1)} / 5`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2">Les heures et le filament incluent les tentatives échouées renseignées. La note moyenne porte sur les avis publiés ce mois-là.</p>
      </details>
    </div>
  );
}

// Liste classée avec une barre fine proportionnelle au nombre d'impressions.
// `by` : grandeur qui fixe la longueur de la barre (nombre d'impressions ou grammes).
function RankList({ title, rows, empty, by = 'count' }) {
  const max = Math.max(1, ...rows.map((r) => r[by]));
  return (
    <div className="card p-4">
      <div className="text-[10px] font-mono tracking-widest text-zinc-500 mb-3">{title}</div>
      {rows.length === 0 ? (
        <div className="text-sm text-zinc-400 italic">{empty}</div>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.key}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate text-zinc-800">{r.name}</span>
                <span className="font-mono text-xs text-zinc-500 shrink-0">
                  {r.count} · {r.grams ? fmtGrams(r.grams) : '— g'}
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-zinc-100 overflow-hidden">
                <div className="h-full bg-violet-600 rounded-full" style={{ width: `${(r[by] / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
