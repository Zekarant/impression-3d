import { useMemo, useState } from 'react';
import { ChevronRight, Download, Euro, Trash2 } from 'lucide-react';
import { buildHistoryReport, buildLedger, serializeHistoryCsv, serializeLedgerCsv } from '../../lib/history-export';
import { formatEuros } from '../../lib/utils';
import { canManagePayment } from '../../lib/payments';
import Field from '../ui/Field';
import AdminCard from './AdminCard';

function downloadCsv(content, filename) {
  const file = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminHistory({ requests, onPayment, onDelete, onDiscussion, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const report = useMemo(() => buildHistoryReport(requests, from, to), [requests, from, to]);
  const ledger = useMemo(() => buildLedger(requests, from, to), [requests, from, to]);

  return (
    <section className="mt-8 border-t border-zinc-200 pt-6" aria-labelledby="admin-history-title">
      <h3 id="admin-history-title">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="admin-history"
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-stone-800 hover:text-violet-800">
          <ChevronRight className={`size-4 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
          Historique ({report.totalCount})
        </button>
      </h3>
      <div id="admin-history" hidden={!open}>
        {open && <div className="space-y-3">
          <div className="card space-y-4 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Du" htmlFor="history-from" className="min-w-[7.5rem] flex-1 sm:flex-none">
                <input id="history-from" type="date" className="field" value={from}
                  aria-invalid={report.invalidRange || undefined} aria-describedby="history-dates"
                  onChange={event => setFrom(event.target.value)} />
              </Field>
              <Field label="Au" htmlFor="history-to" className="min-w-[7.5rem] flex-1 sm:flex-none">
                <input id="history-to" type="date" className="field" value={to}
                  aria-invalid={report.invalidRange || undefined} aria-describedby="history-dates"
                  onChange={event => setTo(event.target.value)} />
              </Field>
              {(from || to) && (
                <button type="button" className="btn btn-ghost min-h-11" onClick={() => { setFrom(''); setTo(''); }}>
                  Effacer les dates
                </button>
              )}
            </div>
            <p id="history-dates" className="text-sm text-stone-600">Dates incluses. Le filtre utilise la date de fin d’impression, ou celle de la demande si la fin est inconnue. Le livre des recettes, lui, filtre sur la date de paiement.</p>
            {report.invalidRange ? (
              <p role="alert" className="text-sm text-rose-700">La date de début doit précéder ou être égale à la date de fin.</p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
                <dl className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Paiements actuels pour la période choisie">
                  <div>
                    <dt className="text-sm text-stone-700">Encaissé</dt>
                    <dd className="font-semibold tabular-nums text-emerald-800">{formatEuros(report.paidCents / 100)}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-stone-700">Reste à régler</dt>
                    <dd className="font-semibold tabular-nums text-amber-900">{formatEuros(report.dueCents / 100)}</dd>
                  </div>
                </dl>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  <button type="button" className="btn btn-secondary min-h-11 w-full sm:w-auto"
                    onClick={() => downloadCsv(serializeHistoryCsv(report.rows), 'historique-impression-3d.csv')} disabled={!report.rows.length}>
                    <Download size={17} aria-hidden="true" /> Exporter l’historique
                  </button>
                  <button type="button" className="btn btn-primary min-h-11 w-full sm:w-auto"
                    title="Un encaissement par ligne, par date de paiement"
                    onClick={() => downloadCsv(serializeLedgerCsv(ledger.rows), 'livre-des-recettes.csv')} disabled={!ledger.rows.length}>
                    <Download size={17} aria-hidden="true" /> Livre des recettes
                  </button>
                </div>
              </div>
            )}
          </div>
          {!report.invalidRange && !report.rows.length && <p className="px-2 text-sm text-stone-600">Aucune demande sur cette période.</p>}
          {report.rows.map(({ request, completedOn }) => (
            <AdminCard key={request.id} req={request} onDiscussion={onDiscussion} compact showCompletionDate={Boolean(completedOn)}>
              {canManagePayment(request) && (
                <button type="button" onClick={() => onPayment(request)} className="btn-icon mr-2"
                  aria-label={request.paid ? 'Gérer le paiement' : 'Marquer comme payé'} title={request.paid ? 'Gérer le paiement' : 'Marquer comme payé'}>
                  <Euro className="size-4" aria-hidden="true" />
                </button>
              )}
              {request.status !== 'completed' && !request.retentionCleanup && !request.invoice && (
                <button type="button" onClick={() => onDelete(request.id)} className="btn-icon text-rose-700 border-rose-200 hover:text-rose-800 hover:border-rose-300"
                  title="Supprimer" aria-label="Supprimer">
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              )}
            </AdminCard>
          ))}
        </div>}
      </div>
    </section>
  );
}
