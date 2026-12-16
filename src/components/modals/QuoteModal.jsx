import { safeModelLink } from '../../lib/model-links';
import { useMemo, useState } from 'react';
import { ThumbsUp, Link2, ExternalLink, Upload, AlertTriangle } from 'lucide-react';
import { buildStockForecast, formatStockGrams, quoteStockWarnings } from '../../lib/spools';
import Modal from '../ui/Modal';
import { buildQuote } from '../../lib/pricing';
import { parseGcode } from '../../lib/gcode-parser';
import { MAX_SLICED_3MF_BYTES, parseSliced3mf } from '../../lib/sliced-3mf';
import { materialDensity } from '../../constants/materials';
import { orderInfo } from '../../constants/order-info';
import { MODEL_RIGHTS, modelRight, rightsValue } from '../../constants/model-rights';
import { localDay } from '../../lib/local-date';
import { formatPickupDate, officialQuote, printEstimate } from '../../lib/quote-order';
import QuoteDetails from '../request/QuoteDetails';
import QuoteFilaments from './QuoteFilaments';
import { quoteFilamentDraft } from '../../lib/quote-filaments';
import PromotionNotice from '../forms/PromotionNotice';

const toInput = (n) => (Number.isFinite(n) && n > 0 ? String(n) : '');

// Ouverte quand le propriétaire valide une demande en attente : il lit poids et
// durée dans son slicer, et le prix s'affiche chez le demandeur dès la validation.
// La plupart des demandes arrivent avec un simple lien, donc sans estimation :
// c'est ici que le prix devient fiable. Les champs sont préremplis si une
// estimation existe déjà (G-code, valeurs saisies par le demandeur).
export default function QuoteModal({ request, pricing, promotions, spools = [], requests = [], saving = false, onConfirm, onSkip, onClose }) {
  const modelLink = safeModelLink(request.link);
  const previousQuote = officialQuote(request);
  const prev = printEstimate(request);
  const [grams, setGrams] = useState(toInput(prev?.grams));
  const [hours, setHours] = useState(toInput(prev?.hours));
  const [pickupBy, setPickupBy] = useState(prev?.order?.pickupBy ?? '');
  const [rightsStatus, setRightsStatus] = useState(prev?.rights?.status ?? '');
  const [credit, setCredit] = useState(prev?.rights?.credit ?? '');
  const [today] = useState(() => localDay(Date.now()));
  const [imported, setImported] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [filaments, setFilaments] = useState(() => quoteFilamentDraft(request));
  const [custom, setCustom] = useState(() => (
    previousQuote && (prev.adjusted || !(prev.grams > 0 || prev.hours > 0))
      ? String(!(prev.grams > 0 || prev.hours > 0) ? prev.promotion?.originalTotal ?? prev.total : prev.total)
      : ''
  ));

  const rows = filaments.map((row, i) => ({ ...row, label: row.label.trim() || `Filament ${i + 1}`, grams: Number(row.grams) }));
  const remaining = Number(grams) - rows.reduce((sum, row) => sum + Math.max(0, row.grams), 0);
  const invalidFilaments = rows.some(row => !Number.isFinite(row.grams) || row.grams < 0);
  const calculateQuote = () => invalidFilaments ? null : buildQuote({
    grams, hours, total: custom, material: request.material, imported, quantity: request.quantity, filaments: rows,
  }, pricing, prev);
  const quote = calculateQuote();
  const validPickup = Boolean(formatPickupDate(pickupBy)) && pickupBy >= today;
  const paidQuote = quote?.total > 0;
  const right = modelRight(rightsStatus);
  const rightsBlocked = paidQuote && !right?.sellable;
  const forecast = useMemo(() => buildStockForecast(spools, requests, request.id), [spools, requests, request.id]);
  const stockWarnings = quoteStockWarnings(request, quote, spools, requests, forecast);

  function sendQuote() {
    const latest = calculateQuote();
    if (!latest || (latest.total > 0 && (!validPickup || !modelRight(rightsStatus)?.sellable))) return;
    const rights = rightsValue(rightsStatus, credit);
    const withRights = rights ? { ...latest, rights } : latest;
    const draft = { grams: Number(grams), hours: Number(hours), override: custom === '' ? null : Number(custom),
      filaments: rows, imported, rightsStatus, credit, pickupBy, previewTotal: latest.total };
    onConfirm(draft, latest.total > 0 ? { ...withRights, order: { ...orderInfo, pickupBy } } : withRights);
  }

  const importPrintFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError('');
    const is3mf = /\.3mf$/i.test(file.name);
    if (!is3mf && !/\.(gcode|gco|g)$/i.test(file.name)) {
      setImportError('Choisis un fichier G-code ou un 3MF slicé.');
      return;
    }
    if (is3mf && file.size > MAX_SLICED_3MF_BYTES) {
      setImportError('Ce 3MF dépasse 256 Mo. Importe directement le G-code ou saisis les valeurs.');
      return;
    }

    setImporting(true);
    try {
      const defaultDensity = materialDensity(request.material) || undefined;
      const stats = is3mf
        ? await parseSliced3mf(file)
        : await parseGcode(file, { defaultDensity, scanPurge: true });
      if (!stats?.grams && !stats?.hours) {
        setImportError(is3mf
          ? 'Aucun poids ni durée exploitable dans ce 3MF. Utilise un 3MF exporté après le découpage ou saisis les valeurs.'
          : 'Aucun poids ni durée trouvé dans ce G-code. Tu peux toujours saisir les valeurs.');
        return;
      }
      if (stats.grams > 0) {
        setGrams(toInput(Math.round(stats.grams * 100) / 100));
        setFilaments(quoteFilamentDraft(request, stats));
      }
      if (stats.hours > 0) setHours(toInput(Math.round(stats.hours * 10_000) / 10_000));
      setImported({ ...stats, fileName: file.name });
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal onClose={saving ? undefined : onClose} size="lg">
      <div className="atelier-kicker mb-2">
        <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" /> {previousQuote ? 'Modifier le devis' : 'Préparer le devis'}
      </div>
      <h3 className="text-2xl font-semibold tracking-tight text-zinc-900 mb-1">{request.partName}</h3>
      <p className="text-sm text-zinc-500 mb-3">
        {request.firstName} {request.lastName}
        {request.quantity > 1 ? ` · ×${request.quantity}` : ''}
      </p>

      {modelLink && (
        <a href={modelLink} target="_blank" rel="noopener noreferrer"
           className="atelier-link text-sm mb-3 break-all">
          <Link2 className="w-3.5 h-3.5 shrink-0" /> {request.link} <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      )}

      <div className="mb-4 space-y-2">
        <p className="text-sm text-zinc-600">Importe un G-code ou un 3MF slicé pour <strong>toutes les pièces de la demande</strong>, ou saisis le poids et la durée.</p>
        <label className="btn btn-secondary cursor-pointer has-[:focus-visible]:outline-2">
          <Upload className="w-4 h-4" aria-hidden="true" />
          {importing ? 'Lecture du fichier…' : 'Importer un G-code ou un 3MF'}
          <input type="file" accept=".gcode,.gco,.g,.3mf" aria-label="Importer un G-code ou un 3MF"
            className="sr-only" onChange={importPrintFile} disabled={importing} />
        </label>
        {importError && <p role="alert" className="text-sm text-rose-700">{importError}</p>}
        {imported && (
          <p role="status" className="text-sm text-zinc-600 break-words">
            {imported.fileName} · {imported.plateCount > 1 && `${imported.plateCount} plateaux · `}
            {imported.grams && imported.hours ? 'Poids et durée importés' : 'Import partiel. Vérifie le poids et la durée.'}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-zinc-600">Poids total (g)</span>
          <input type="number" min="0" step="any" inputMode="decimal" autoFocus
                 className="field font-mono" placeholder="Ex : 45"
                 value={grams} disabled={importing} onChange={(e) => setGrams(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-zinc-600">Durée totale (h)</span>
          <input type="number" min="0" step="any" inputMode="decimal"
                 className="field font-mono" placeholder="Ex : 2.5"
                 value={hours} disabled={importing} onChange={(e) => setHours(e.target.value)} />
        </label>
      </div>

      <QuoteFilaments rows={filaments} onChange={setFilaments} material={request.material} remaining={remaining} disabled={importing} />
      {invalidFilaments && <p role="alert" className="mb-3 text-sm text-rose-700">Le poids de chaque filament doit être positif ou nul.</p>}
      {!!promotions?.length && !quote?.promotion && <div className="mb-3"><PromotionNotice promotions={promotions} /></div>}
      <QuoteDetails quote={quote} gcode={imported?.format === 'gcode' ? imported : quote?.gcode} title="Total du devis" live>
        {imported?.format === 'gcode' && imported.grams > 0 && quote && Math.round(imported.grams * 100) / 100 !== quote.grams && (
          <p className="text-sm text-stone-600 mt-2">Le devis utilise le poids modifié. Les mesures du G-code restent affichées à titre indicatif.</p>
        )}
        {quote && quote.total === 0 && (
          <p className="text-xs text-stone-600 mt-2">La demande gratuite entre directement en file.</p>
        )}
        <label className="flex flex-wrap items-center gap-2 mt-3">
          <span className="text-sm text-stone-600">{Number(grams) > 0 || Number(hours) > 0 ? 'Ajuster le prix final (€)' : 'Saisir un forfait avant remise (€)'}</span>
          <input type="number" min="0" step="0.01" inputMode="decimal"
                 className="field font-mono text-sm" style={{ maxWidth: '110px' }}
                 placeholder="Facultatif"
                 value={custom} onChange={(e) => setCustom(e.target.value)} />
        </label>
      </QuoteDetails>

      {paidQuote && (
        <label className="mt-4 flex flex-wrap items-center gap-2 text-sm text-stone-700">
          Pièce prête au plus tard le
          <input type="date" className="field max-w-48" min={today} required value={pickupBy}
            onChange={event => setPickupBy(event.target.value)} />
        </label>
      )}

      <fieldset className="mt-4 space-y-2 rounded-lg border border-stone-200 p-3">
        <legend className="px-1 text-sm font-semibold text-stone-800">Droits sur le modèle</legend>
        <p className="text-xs text-stone-600">Vérifie la licence sur la page du modèle avant d’envoyer un devis payant.</p>
        <select className="field" aria-label="Droits sur le modèle" value={rightsStatus}
          onChange={event => setRightsStatus(event.target.value)}>
          <option value="">À vérifier</option>
          {Object.entries(MODEL_RIGHTS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {right?.credit && (
          <input className="field text-sm" maxLength={300} aria-label="Auteur à citer"
            placeholder="Auteur à citer, ex. « Support casque » par Alex, CC BY 4.0"
            value={credit} onChange={event => setCredit(event.target.value)} />
        )}
        {rightsStatus === 'blocked' && (
          <p role="alert" className="text-sm text-rose-700">Ce modèle ne peut pas être vendu. Refuse la demande ou propose une alternative (licence libre, modèle générique, pièce « compatible avec » sans logo).</p>
        )}
      </fieldset>

      {stockWarnings.length > 0 && (
        <div role="status" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="w-4 h-4" aria-hidden="true" /> Stock de filament à vérifier</p>
          <ul className="mt-1 list-disc pl-5">
            {stockWarnings.map((warning, index) => {
              if (warning.kind === 'short') return (
                <li key={`short-${index}`}>
                  {warning.spoolName} · <strong>{formatStockGrams(warning.needed - warning.available)} manquants</strong>
                  {' '}({formatStockGrams(warning.available)} disponibles pour {formatStockGrams(warning.needed)} nécessaires).
                </li>
              );
              if (warning.kind === 'missing') return (
                <li key={`missing-${index}`}>
                  {warning.label} · aucune bobine correspondante.
                </li>
              );
              return <li key="unassigned">{formatStockGrams(warning.grams)} restent à attribuer à une bobine.</li>;
            })}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mt-6 justify-end">
        <button onClick={onClose} className="btn btn-secondary">Annuler</button>
        <button onClick={onSkip} disabled={importing || saving} className="btn btn-secondary">Valider sans prix</button>
        <button onClick={sendQuote}
          disabled={saving || importing || !quote || (paidQuote && !validPickup) || rightsBlocked} className="btn btn-primary">
          <ThumbsUp className="w-4 h-4" /> {quote && quote.total === 0 ? 'Valider gratuitement' : 'Envoyer le devis'}
        </button>
      </div>
    </Modal>
  );
}
