import { MATERIALS } from '../../constants/materials';
import { MAX_REQUEST_QUANTITY } from '../../lib/request-edits';
import { filamentRate } from '../../lib/pricing';
import { formatEuros } from '../../lib/utils';
import Field from '../ui/Field';
import ColorPicker from './ColorPicker';

export default function SubmissionSettings({ form, update, pricing, stockColors }) {
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        <Field label="Quantité" htmlFor="print-quantity">
          <div className="grid w-fit grid-cols-[44px_5rem_44px]">
            <button type="button" onClick={() => update('quantity', Math.max(1, form.quantity - 1))}
              className="btn-icon !h-11 !w-11 !rounded-r-none !border-r-0" aria-label="Réduire la quantité"
              disabled={form.quantity <= 1}>−</button>
            <input id="print-quantity" type="number" inputMode="numeric" min="1" max={MAX_REQUEST_QUANTITY} step="1" value={form.quantity}
              onChange={event => update('quantity', Math.min(MAX_REQUEST_QUANTITY, Math.max(1, Number.parseInt(event.target.value, 10) || 1)))}
              className="field !rounded-none text-center" />
            <button type="button" onClick={() => update('quantity', form.quantity + 1)}
              className="btn-icon !h-11 !w-11 !rounded-l-none !border-l-0" aria-label="Augmenter la quantité"
              disabled={form.quantity >= MAX_REQUEST_QUANTITY}>+</button>
          </div>
        </Field>
        <Field label="Matériau" htmlFor="print-material" hint={`Filament ${formatEuros(filamentRate(pricing, form.material))} / kg`}>
          <select id="print-material" className="field" value={form.material}
            onChange={event => update('material', event.target.value)}>
            {Object.entries(MATERIALS).map(([key, material]) => (
              <option key={key} value={key}>{material.name}</option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="Couleurs">
        <ColorPicker mode={form.colorType} mono={form.color} multi={form.colors}
          availableColors={stockColors ? stockColors[form.material] ?? [] : null}
          onChangeMode={mode => update('colorType', mode)}
          onChangeMono={color => update('color', color)}
          onChangeMulti={colors => update('colors', colors)} />
      </Field>
    </div>
  );
}
