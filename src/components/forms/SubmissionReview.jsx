import { materialName } from '../../constants/materials';
import Field from '../ui/Field';
import PriceEstimator from './PriceEstimator';

const NON_BLANK = /.*\S.*/.source;

export default function SubmissionReview({ form, update, onEdit, estimate, format, submitting }) {
  const colors = form.colorType === 'multi' ? form.colors : [form.color].filter(Boolean);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <ReviewBlock title="Pièce" onEdit={() => onEdit(0)} disabled={submitting}>
          <p className="font-medium [overflow-wrap:anywhere]">{form.partName}</p>
          {form.file && <p className="break-all text-sm text-stone-700">{form.file.name}</p>}
          {form.link && <p className="break-all text-sm text-stone-700">{form.link}</p>}
          {form.description && <p className="whitespace-pre-wrap text-sm text-stone-700 [overflow-wrap:anywhere]">{form.description}</p>}
        </ReviewBlock>
        <ReviewBlock title="Réglages" onEdit={() => onEdit(1)} disabled={submitting}>
          <p>{form.quantity} {form.quantity === 1 ? 'exemplaire' : 'exemplaires'} · {materialName(form.material)}</p>
          <p className="text-sm text-stone-700">
            {colors.length ? colors.map(color => color.name).join(' → ') : 'Aucune couleur sélectionnée'}
          </p>
        </ReviewBlock>
      </div>

      {estimate
        ? <PriceEstimator estimate={estimate} format={format} />
        : <p className="rounded-xl bg-[var(--brand-soft)] p-3 text-sm text-stone-800">Le prix sera indiqué dans ton devis, dans « Mes demandes ».</p>}

      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={submitting}>
        <legend className="mb-2 font-semibold">Tes coordonnées</legend>
        <Field label="Prénom" htmlFor="print-first-name" required>
          <input id="print-first-name" className="field" autoComplete="given-name" required maxLength={100} pattern={NON_BLANK}
            value={form.firstName} onChange={event => update('firstName', event.target.value)} />
        </Field>
        <Field label="Nom" htmlFor="print-last-name" required>
          <input id="print-last-name" className="field" autoComplete="family-name" required maxLength={100} pattern={NON_BLANK}
            value={form.lastName} onChange={event => update('lastName', event.target.value)} />
        </Field>
      </fieldset>
    </div>
  );
}

function ReviewBlock({ title, onEdit, disabled, children }) {
  return (
    <section className="min-w-0 space-y-1 rounded-xl border border-stone-200 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        <button type="button" onClick={onEdit} disabled={disabled}
          className="atelier-link min-h-10 text-sm disabled:opacity-50" aria-label={`Modifier · ${title}`}>
          Modifier
        </button>
      </div>
      {children}
    </section>
  );
}
