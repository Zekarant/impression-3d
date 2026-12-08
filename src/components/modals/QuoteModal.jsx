import { useState } from 'react';
import { ThumbsUp, Euro, Link2, ExternalLink } from 'lucide-react';
import Modal from '../ui/Modal';
import { buildQuote, DEFAULT_PRICING } from '../../lib/pricing';
import { formatEuros } from '../../lib/utils';

const toInput = (n) => (typeof n === 'number' && n > 0 ? String(Math.round(n * 10) / 10) : '');

// Ouverte quand le propriétaire valide une demande en attente : il lit poids et
// durée dans son slicer, et le prix s'affiche chez le demandeur dès la validation.
// La plupart des demandes arrivent avec un simple lien, donc sans estimation :
// c'est ici que le prix devient fiable. Les champs sont préremplis si une
// estimation existe déjà (G-code, valeurs saisies par le demandeur).
export default function QuoteModal({ request, pricing, onConfirm, onSkip, onClose }) {
  const prev = request.estimate || null;
  const [grams, setGrams] = useState(toInput(prev?.grams));
  const [hours, setHours] = useState(toInput(prev?.hours));
  const [custom, setCustom] = useState('');

  const effective = pricing || DEFAULT_PRICING;
  const computed = buildQuote({ grams, hours }, effective, prev);
  const quote = buildQuote({ grams, hours, total: custom }, effective, prev);

  return (
    <Modal onClose={onClose} size="lg">
      <div className="flex items-center gap-2 text-[11px] font-mono tracking-[0.2em] text-zinc-500 mb-2">
        <ThumbsUp className="w-3.5 h-3.5" /> VALIDER LA DEMANDE
      </div>
      <h3 className="text-2xl font-bold text-zinc-900 mb-1">{request.partName}</h3>
      <p className="text-sm text-zinc-500 mb-3">
        {request.firstName} {request.lastName}
        {request.quantity > 1 ? ` · ×${request.quantity}` : ''}
      </p>

      {request.link && (
        <a href={request.link} target="_blank" rel="noopener noreferrer"
           className="text-sm inline-flex items-center gap-1 mb-3 text-violet-700 hover:underline break-all">
          <Link2 className="w-3.5 h-3.5 shrink-0" /> {request.link} <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      )}

      <p className="text-sm text-zinc-600 mb-4">
        Indique le poids et la durée lus dans ton slicer, <strong>pour toutes les pièces de la demande</strong>.
        Le demandeur reçoit une notification et doit <strong>accepter ou refuser le prix</strong> dans « Mes demandes » avant d'entrer en file.
      </p>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-mono tracking-wider text-zinc-500">POIDS TOTAL (g)</span>
          <input type="number" min="0" step="1" inputMode="decimal" autoFocus
                 className="field font-mono" placeholder="Ex : 45"
                 value={grams} onChange={(e) => setGrams(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-mono tracking-wider text-zinc-500">DURÉE TOTALE (h)</span>
          <input type="number" min="0" step="0.1" inputMode="decimal"
                 className="field font-mono" placeholder="Ex : 2.5"
                 value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
      </div>

      <div className="mt-4 rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-indigo-50 p-4">
        <div className="flex items-center gap-1.5 text-[10px] font-mono tracking-widest text-violet-700 font-semibold mb-1">
          <Euro className="w-3 h-3" /> PRIX ANNONCÉ AU DEMANDEUR
        </div>
        <div className="text-3xl font-bold text-zinc-900 font-mono">
          {quote ? formatEuros(quote.total) : '—'}
        </div>
        {computed && (
          <div className="text-[11px] text-zinc-500 mt-1">
            Calculé : {formatEuros(computed.total)}
            {quote?.adjusted && <span className="text-amber-700"> · prix ajusté à la main</span>}
          </div>
        )}
        {quote && quote.total === 0 && (
          <div className="text-[11px] text-emerald-700 mt-1">Gratuit : la demande sera validée directement, sans attendre de réponse.</div>
        )}
        <label className="flex items-center gap-2 mt-3">
          <span className="text-xs text-zinc-600 shrink-0">Ajuster le prix (€)</span>
          <input type="number" min="0" step="0.5" inputMode="decimal"
                 className="field font-mono text-sm" style={{ maxWidth: '110px' }}
                 placeholder={computed ? String(computed.total) : 'forfait'}
                 value={custom} onChange={(e) => setCustom(e.target.value)} />
        </label>
      </div>

      <div className="flex flex-wrap gap-2 mt-6 justify-end">
        <button onClick={onClose} className="btn btn-secondary">ANNULER</button>
        <button onClick={onSkip} className="btn btn-secondary">VALIDER SANS PRIX (EN FILE)</button>
        <button onClick={() => onConfirm(quote)} disabled={!quote} className="btn btn-primary">
          <ThumbsUp className="w-4 h-4" /> {quote && quote.total === 0 ? 'VALIDER (GRATUIT)' : 'ENVOYER CE PRIX'}
        </button>
      </div>
    </Modal>
  );
}
