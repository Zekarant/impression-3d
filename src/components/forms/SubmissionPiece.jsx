import { AlertCircle, Link2, PencilLine, Sparkles, Upload, X } from 'lucide-react';
import { cls } from '../../lib/utils';
import Field from '../ui/Field';
import ModelViewer from '../request/ModelViewer';

const sourceAction = 'flex min-h-11 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 text-left text-sm font-medium text-stone-800 hover:border-violet-300 hover:bg-violet-50 sm:justify-center';
const selectedAction = 'border-violet-300 bg-violet-50 text-violet-800';
const NON_BLANK = /.*\S.*/.source;

export default function SubmissionPiece({
  form, update, details, onToggleDetail, onFile, onRemoveFile, onRemovePrintStats, fileError, invalidLink, parsing, printStats,
}) {
  return (
    <div className="space-y-5">
      <Field label="Nom de la pièce" htmlFor="print-part" required>
        <input id="print-part" className="field" placeholder="Ex. Support de téléphone"
          required maxLength={200} pattern={NON_BLANK} value={form.partName}
          onChange={event => update('partName', event.target.value)} />
      </Field>

      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <label className={cls(sourceAction, 'cursor-pointer has-[:focus-visible]:outline-2', parsing && 'pointer-events-none opacity-60')}>
            <Upload size={18} aria-hidden="true" />
            {form.file ? 'Changer le fichier' : 'Ajouter un fichier'}
            <input type="file" accept=".stl,.3mf,.obj,.gcode,.gco,.g,.zip" className="sr-only"
              onChange={onFile} disabled={parsing} />
          </label>
          <button type="button" className={cls(sourceAction, details.link && selectedAction)}
            aria-expanded={details.link} onClick={() => onToggleDetail('link')}>
            <Link2 size={18} aria-hidden="true" /> Coller un lien
          </button>
          <button type="button" className={cls(sourceAction, details.description && selectedAction)}
            aria-expanded={details.description} onClick={() => onToggleDetail('description')}>
            <PencilLine size={18} aria-hidden="true" /> Décrire ma pièce
          </button>
        </div>
        {form.file && (
          <div className="rounded-lg border border-violet-200 bg-violet-50/50 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 break-all text-sm font-medium">{form.file.name}</span>
              {typeof form.file.size === 'number' && <span className="shrink-0 text-xs text-stone-600">{Math.round(form.file.size / 1024)} ko</span>}
              <button type="button" disabled={parsing} onClick={onRemoveFile} aria-label="Retirer le fichier" className="btn-icon shrink-0">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <ModelViewer file={form.file} />
          </div>
        )}
        {parsing && (
          <p role="status" className="flex items-center gap-2 text-sm text-violet-800">
            <Sparkles size={16} aria-hidden="true" /> Analyse du fichier en cours…
          </p>
        )}
        {fileError && (
          <p role="alert" className="flex items-start gap-2 text-sm text-rose-700">
            <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {fileError}
          </p>
        )}
        {printStats && !printStats.attached && (
          <div className="flex items-center gap-2 rounded-lg bg-stone-100 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 break-all">Estimation issue de {printStats.fileName} (fichier non joint)</span>
            <button type="button" onClick={onRemovePrintStats} disabled={parsing} className="btn-icon shrink-0" aria-label="Retirer l’estimation du G-code">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        {details.link && (
          <Field label="Lien vers le modèle" htmlFor="print-link">
            <input id="print-link" className="field" inputMode="url" maxLength={2000} placeholder="https://makerworld.com/…"
              aria-invalid={invalidLink || undefined} aria-describedby={invalidLink ? "print-link-error" : undefined}
              value={form.link} onChange={event => update('link', event.target.value)} />
            {invalidLink && <p id="print-link-error" role="alert" className="mt-1 text-sm text-rose-700">
              Indique un lien complet commençant par https:// ou http://.
            </p>}
          </Field>
        )}
        {details.description && (
          <Field label="Description" htmlFor="print-description" hint="Indique les dimensions, l’usage ou les contraintes que tu connais.">
            <textarea id="print-description" className="field" rows={3} maxLength={5000} value={form.description}
              onChange={event => update('description', event.target.value)} />
          </Field>
        )}
        <p className="text-sm text-stone-600">Le fichier est facultatif. Taille maximale de la pièce jointe&nbsp;: 10 Mo.</p>
      </div>
    </div>
  );
}
