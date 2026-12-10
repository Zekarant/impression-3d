import { useState } from 'react';
import { ThumbsUp, Link2, ExternalLink } from 'lucide-react';
import Modal from '../ui/Modal';
import { buildQuote } from '../../lib/pricing';
import QuoteDetails from '../request/QuoteDetails';

const toInput = (n) => (typeof n === 'number' && n > 0 ? String(n) : '');

// Ouverte quand le propriétaire valide une demande en attente : il lit poids et
// durée dans son slicer, et le prix s'affiche chez le demandeur dès la validation.
// La plupart des demandes arrivent avec un simple lien, donc sans estimation :
// c'est ici que le prix devient fiable. Les champs sont préremplis si une
// estimation existe déjà (G-code, valeurs saisies par le demandeur).
export default function QuoteModal({ request, pricing, onConfirm, onSkip, onClose }) {
  const prev = request.estimate || null;
  const [grams, setGrams] = useState(toInput(prev?.grams));
  const [hours, setHours] = useState(toInput(prev?.hours));
  const [custom, setCustom] = useState(() => (
    prev?.source === 'quote' && (prev.adjusted || !(prev.grams > 0 || prev.hours > 0))
      ? String(prev.total)
      : ''
  ));

  const quote = buildQuote({ grams, hours, total: custom, material: request.material }, pricing, prev);

  return (
    <Modal onClose={onClose} size="lg">
      <div className="atelier-kicker mb-2">
        <ThumbsUp className="w-3.5 h-3.5" /> {prev?.source === 'quote' ? 'Modifier le devis' : 'Préparer le devis'}
      </div>
      <h3 className="text-2xl font-bold text-zinc-900 mb-1">{request.partName}</h3>
      <p className="text-sm text-zinc-500 mb-3">
        {request.firstName} {request.lastName}
        {request.quantity > 1 ? ` · ×${request.quantity}` : ''}
      </p>

      {request.link && (
        <a href={request.link} target="_blank" rel="noopener noreferrer"
           className="atelier-link text-sm mb-3 break-all">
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
          <input type="number" min="0" step="any" inputMode="decimal" autoFocus
                 className="field font-mono" placeholder="Ex : 45"
                 value={grams} onChange={(e) => setGrams(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-mono tracking-wider text-zinc-500">DURÉE TOTALE (h)</span>
          <input type="number" min="0" step="any" inputMode="decimal"
                 className="field font-mono" placeholder="Ex : 2.5"
                 value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
      </div>

      <QuoteDetails quote={quote} title="Total du devis" live>
        {quote && quote.total === 0 && (
          <p className="text-xs text-stone-600 mt-2">La demande gratuite entre directement en file.</p>
        )}
        <label className="flex flex-wrap items-center gap-2 mt-3">
          <span className="text-sm text-stone-600">Ajuster le total (€)</span>
          <input type="number" min="0" step="0.01" inputMode="decimal"
                 className="field font-mono text-sm" style={{ maxWidth: '110px' }}
                 placeholder="Facultatif"
                 value={custom} onChange={(e) => setCustom(e.target.value)} />
        </label>
      </QuoteDetails>

      <div className="flex flex-wrap gap-2 mt-6 justify-end">
        <button onClick={onClose} className="btn btn-secondary">Annuler</button>
        <button onClick={onSkip} className="btn btn-secondary">Valider sans prix</button>
        <button onClick={() => onConfirm(quote)} disabled={!quote} className="btn btn-primary">
          <ThumbsUp className="w-4 h-4" /> {quote && quote.total === 0 ? 'Valider gratuitement' : 'Envoyer le devis'}
        </button>
      </div>
    </Modal>
  );
}
