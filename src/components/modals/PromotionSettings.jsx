import { Plus, X } from 'lucide-react';
import { isValidPromotion, promotionDraft, promotionLabel, readPromotionDraft } from '../../lib/promotions';
import { MAX_REQUEST_QUANTITY } from '../../lib/request-edits';
import { uid } from '../../lib/utils';
import Field from '../ui/Field';

export default function PromotionSettings({ drafts, selected, onSelect, onChange, error }) {
  const draft = drafts.find(item => item.id === selected);
  const addPromotion = () => {
    const created = { ...promotionDraft(), id: uid(), enabled: true };
    onChange([...drafts, created]);
    onSelect(created.id);
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-600">Chaque promotion a ses dates. Si plusieurs offres sont éligibles, la plus avantageuse s’applique automatiquement au devis.</p>
      {drafts.length > 0 && <ul className="space-y-2" aria-label="Promotions enregistrées dans les paramètres">
        {drafts.map((item, index) => {
          const offer = readPromotionDraft({ ...item, enabled: true });
          const label = isValidPromotion(offer) ? promotionLabel(offer) : `Promotion ${index + 1} à compléter`;
          return (
            <li key={item.id} className={`flex items-center gap-2 rounded-xl border p-2 ${selected === item.id ? 'border-violet-300 bg-violet-50' : 'border-zinc-200'}`}>
              <button type="button" className="min-h-11 flex-1 px-2 text-left text-sm text-violet-950"
                onClick={() => onSelect(item.id)} aria-pressed={selected === item.id}>
                <span className="block font-semibold">{label}</span>
                <span className="text-xs text-zinc-600">
                  {item.enabled ? [item.start?.slice(0, 10), item.end?.slice(0, 10)].filter(Boolean).join(' → ') : 'Désactivée'}
                </span>
              </button>
              <button type="button" className="btn btn-ghost min-h-11" aria-label={`Retirer la promotion ${index + 1}`}
                onClick={() => { onChange(drafts.filter(value => value.id !== item.id)); if (selected === item.id) onSelect(null); }}>
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>}
      {draft && <PromotionEditor draft={draft} error={error}
        onChange={updated => onChange(drafts.map(item => item.id === draft.id ? updated : item))} />}
      <button type="button" className="btn btn-secondary" onClick={addPromotion}>
        <Plus size={16} aria-hidden="true" /> Ajouter une promotion
      </button>
    </div>
  );
}

function PromotionEditor({ draft, onChange, error }) {
  const update = (key, value) => onChange({ ...draft, [key]: value });
  return (
    <div className="space-y-4 rounded-xl border border-violet-200 p-3 sm:p-4">
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" className="size-4 accent-violet-700" checked={draft.enabled}
          onChange={event => update('enabled', event.target.checked)} />
        Autoriser cette promotion pendant la période
      </label>
        <Field label="Type de promotion" htmlFor="promo-type">
          <select id="promo-type" className="field" value={draft.type} onChange={event => update('type', event.target.value)}>
            <option value="percent">Remise en pourcentage</option>
            <option value="free">Exemplaires offerts</option>
          </select>
        </Field>
        {draft.type === 'percent' ? (
          <Field label="Remise (%)" htmlFor="promo-percent">
            <input id="promo-percent" type="number" min="0.01" max="100" step="0.01" className="field"
              value={draft.percent} onChange={event => update('percent', event.target.value)} />
          </Field>
        ) : <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Exemplaires offerts" htmlFor="promo-free">
              <input id="promo-free" type="number" min="1" max={MAX_REQUEST_QUANTITY} className="field"
                value={draft.free} onChange={event => update('free', event.target.value)} />
            </Field>
            <Field label="À partir de (exemplaires)" htmlFor="promo-min">
              <input id="promo-min" type="number" min="1" max={MAX_REQUEST_QUANTITY} className="field"
                value={draft.minimum} onChange={event => update('minimum', event.target.value)} />
            </Field>
          </div>
          <p className="text-sm text-zinc-600">Par exemple, 1 offert dès 3 signifie que la personne reçoit 3 exemplaires et en paie 2.</p>
        </>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Début" htmlFor="promo-start">
            <input id="promo-start" type="datetime-local" className="field min-w-0"
              value={draft.start} onChange={event => update('start', event.target.value)} />
          </Field>
          <Field label="Fin" htmlFor="promo-end">
            <input id="promo-end" type="datetime-local" className="field min-w-0"
              value={draft.end} onChange={event => update('end', event.target.value)} />
          </Field>
        </div>
        <p className="text-xs text-zinc-600">Horaires dans ton fuseau ({Intl.DateTimeFormat().resolvedOptions().timeZone}).</p>
      {error && <p role="alert" className="text-sm text-rose-700">Vérifie le montant et la période. La fin doit suivre le début et le nombre offert ne peut pas dépasser le seuil.</p>}
    </div>
  );
}
