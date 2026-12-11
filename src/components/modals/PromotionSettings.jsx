import { isValidPromotion, promotionLabel, readPromotionDraft } from '../../lib/promotions';
import { MAX_REQUEST_QUANTITY } from '../../lib/request-edits';
import Field from '../ui/Field';

export default function PromotionSettings({ draft, onChange, error }) {
  const update = (key, value) => onChange({ ...draft, [key]: value });
  const offer = readPromotionDraft(draft);
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" className="size-4 accent-violet-700" checked={draft.enabled}
          onChange={event => update('enabled', event.target.checked)} />
        Programmer une promotion
      </label>
      <p className="text-sm text-zinc-600">Elle s’applique aux estimations et aux nouveaux devis pendant la période choisie.</p>
      {draft.enabled && <>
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
        {isValidPromotion(offer) && <p className="rounded-lg bg-violet-50 p-3 font-medium text-violet-950">{promotionLabel(offer)}</p>}
      </>}
      {error && <p role="alert" className="text-sm text-rose-700">Vérifie le montant et la période. La fin doit suivre le début et le nombre offert ne peut pas dépasser le seuil.</p>}
    </div>
  );
}
