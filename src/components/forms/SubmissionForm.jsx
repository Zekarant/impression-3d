import { useState, useRef } from 'react';
import { Send, Upload, X, AlertCircle, Link2, Sparkles } from 'lucide-react';
import { DEFAULT_COLOR } from '../../constants/colors';
import { MATERIALS, DEFAULT_MATERIAL, materialDensity } from '../../constants/materials';
import { parseModel } from '../../lib/model-parser';
import { parseGcode } from '../../lib/gcode-parser';
import { estimatePrice, estimatePriceFromPrint, filamentRate, DEFAULT_PRICING } from '../../lib/pricing';
import { formatEuros } from '../../lib/utils';
import { MAX_REQUEST_FILE_BYTES } from '../../lib/request-edits';

const MAX_ATTACH_BYTES = MAX_REQUEST_FILE_BYTES;
const NON_BLANK = /.*\S.*/.source;
const isGcode = (file) => /\.(gcode|gco|g)$/i.test(file?.name || '');
import Field from '../ui/Field';
import ColorPicker from './ColorPicker';
import PriceEstimator from './PriceEstimator';

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  partName: '',
  description: '',
  quantity: 1,
  material: DEFAULT_MATERIAL,
  colorType: 'mono',
  color: DEFAULT_COLOR,
  colors: [],
  link: '',
  file: null,
};

// Sépare un displayName "Prénom Nom" en deux champs. Tolérant aux noms composés.
const splitDisplayName = (name) => {
  if (!name) return ['', ''];
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return [parts[0], ''];
  return [parts[0], parts.slice(1).join(' ')];
};

const initialForm = (user, repeatSource) => {
  const [firstName, lastName] = splitDisplayName(user?.displayName);
  if (!repeatSource) return { ...EMPTY_FORM, firstName, lastName };
  return {
    ...EMPTY_FORM,
    firstName: repeatSource.firstName || firstName,
    lastName: repeatSource.lastName || lastName,
    partName: repeatSource.partName ?? '',
    description: repeatSource.description ?? '',
    quantity: repeatSource.quantity || 1,
    material: materialDensity(repeatSource.material) ? repeatSource.material : DEFAULT_MATERIAL,
    colorType: repeatSource.colorType === 'multi' ? 'multi' : 'mono',
    color: repeatSource.color ?? DEFAULT_COLOR,
    colors: Array.isArray(repeatSource.colors) ? repeatSource.colors : [],
    link: repeatSource.link ?? '',
    file: repeatSource.file ?? null,
  };
};

export default function SubmissionForm({ onSubmit, pricing, stockColors, user, repeatSource }) {
  const [form, setForm] = useState(() => initialForm(user, repeatSource));
  const [fileError, setFileError] = useState('');
  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [volumeCm3, setVolumeCm3] = useState(() => repeatSource?.file ? repeatSource.volumeCm3 ?? null : null);
  const [stlFormat, setStlFormat] = useState(null);
  // Stats lues dans un G-code : { grams, hours, perFilament, fileName, attached }.
  // Plus fiables que le volume STL (temps et poids réels du slicer).
  const [printStats, setPrintStats] = useState(null);
  const fileInputRef = useRef(null);

  const update = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  // Recalcule l'estimation à chaque fois que le volume, la quantité ou les
  // tarifs admin changent. L'estimation est mémorisée dans le state local.
  const effectivePricing = pricing || DEFAULT_PRICING;
  // Priorité : G-code (réel) > volume du STL (approximation).
  const estimate = printStats
    ? estimatePriceFromPrint({ ...printStats, quantity: form.quantity, material: form.material }, effectivePricing)
    : volumeCm3
      ? estimatePrice(
          { volumeCm3, quantity: form.quantity, density: materialDensity(form.material), material: form.material },
          effectivePricing,
        )
      : null;

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError('');
    setVolumeCm3(null);
    setStlFormat(null);
    setPrintStats(null);

    // G-code : on lit temps et poids réels du slicer. Seuls les commentaires du
    // début et de la fin sont lus, donc même un fichier de 100 Mo est analysé
    // instantanément. Au-delà de 10 Mo il ne peut pas être joint : on garde
    // l'estimation et on le signale.
    if (isGcode(file)) {
      setParsing(true);
      const stats = await parseGcode(file, { defaultDensity: materialDensity(form.material) || undefined });
      setParsing(false);
      const tooBig = file.size > MAX_ATTACH_BYTES;
      if (stats) {
        setPrintStats({
          grams: stats.grams, hours: stats.hours, perFilament: stats.perFilament,
          fileName: file.name, attached: !tooBig,
        });
      } else {
        setFileError("Aucune donnée de temps ou de poids trouvée dans ce G-code (estimation indisponible).");
      }
      if (tooBig) {
        setFileError(
          stats
            ? `Ce G-code dépasse 10 Mo : il ne sera pas joint, mais son estimation (${stats.grams.toFixed(0)} g, ${stats.hours.toFixed(1)} h) est conservée. Ajoute le STL ou un lien pour que le propriétaire ait le modèle.`
            : "Le fichier dépasse 10 Mo. Utilise plutôt un lien (MakerWorld, Drive…).",
        );
        e.target.value = '';
      } else {
        update('file', file);
      }
      return;
    }

    if (file.size > MAX_ATTACH_BYTES) {
      setFileError("Le fichier dépasse 10 Mo. Utilise plutôt un lien (MakerWorld, Drive…).");
      e.target.value = '';
      return;
    }

    // On conserve l'objet File tel quel : il sera découpé et stocké dans la
    // collection Firestore `files` au moment de la soumission (jamais en base64
    // dans le document de la file).
    update('file', file);

    // Parsing STL/3MF en parallèle pour l'estimation (best-effort, ne bloque rien)
    const isModel = /\.(stl|3mf)$/i.test(file.name);
    console.log('[estimation] fichier =', file.name, '| reconnu STL/3MF =', isModel);
    if (isModel) {
      setParsing(true);
      const result = await parseModel(file);
      setParsing(false);
      console.log('[estimation] résultat du parsing =', result);
      if (result && result.volumeCm3 > 0) {
        setVolumeCm3(result.volumeCm3);
        setStlFormat(result.format);
      } else {
        setFileError("Le volume n'a pas pu être calculé depuis ce fichier (estimation indisponible), mais tu peux quand même envoyer la demande.");
      }
    } else {
      console.log('[estimation] extension non reconnue → pas d’estimation (seuls .stl et .3mf sont analysés)');
    }
  };

  const removeFile = () => {
    update('file', null);
    setVolumeCm3(null);
    setStlFormat(null);
    setPrintStats(null);
    setFileError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Si on change la quantité, l'estimation se met à jour automatiquement
  // via le calcul ci-dessus. Pas besoin d'effet supplémentaire.

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || parsing) return;

    const request = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      partName: form.partName.trim(),
      description: form.description.trim(),
      quantity: form.quantity,
      material: form.material,
      colorType: form.colorType,
      color: form.colorType === 'mono' ? form.color : null,
      colors: form.colorType === 'multi' ? form.colors : [],
      link: form.link.trim(),
      file: form.file,
      estimate: estimate ? {
        total: estimate.total,
        grams: estimate.grams,
        hours: estimate.hours,
        source: estimate.source || 'volume',
        // Poids par filament (multi-couleurs), pour un futur décompte des bobines.
        perFilament: printStats?.perFilament || null,
      } : null,
      volumeCm3,
      ownerUid: user?.uid || null,
      ownerEmail: user?.email || null,
    };
    setSubmitting(true);
    try {
      await onSubmit(request);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <header className="mb-6">
        <h1 className="atelier-display text-4xl font-bold">Nouvelle demande</h1>
        <p className="mt-2 text-stone-700">
          {repeatSource
            ? 'Vérifie les réglages de la pièce et ajuste la quantité si besoin. Tu recevras un nouveau devis.'
            : 'Décris la pièce que tu veux imprimer. Tu recevras ton devis dans « Mes demandes ».'}
        </p>
        <p className="mt-2 text-sm text-stone-600">Les champs marqués d’un astérisque sont obligatoires.</p>
      </header>

      <form className="card p-5 sm:p-7 space-y-5" onSubmit={handleSubmit}>
        <Field label="Nom de la pièce" htmlFor="print-part" required>
          <input
            id="print-part"
            className="field"
            placeholder="Ex. Support de téléphone"
            required pattern={NON_BLANK}
            value={form.partName}
            onChange={(e) => update('partName', e.target.value)}
          />
        </Field>

        <Field label="Description (facultatif)" htmlFor="print-description" hint="Indique les dimensions, l’usage ou les contraintes que tu connais.">
          <textarea
            id="print-description"
            className="field" rows={3}
            placeholder="Ex: 80 × 40 mm, doit supporter 500 g, idéalement en PETG…"
            value={form.description}
            onChange={(e) => update('description', e.target.value)}
          />
        </Field>

        <Field label="Modèle 3D (facultatif)" hint="Joins un fichier de 10 Mo maximum ou colle le lien vers ton modèle.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Link2 className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                className="field pl-9"
                aria-label="Lien vers le modèle"
                placeholder="https://makerworld.com/…"
                value={form.link}
                onChange={(e) => update('link', e.target.value)}
              />
            </div>
            <div>
              {!form.file ? (
                <label className="btn btn-secondary w-full cursor-pointer has-[:focus-visible]:outline-2">
                  <Upload className="w-4 h-4" />
                  Choisir un fichier
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".stl,.3mf,.obj,.gcode,.zip"
                    className="sr-only"
                    aria-label="Choisir un fichier 3D"
                    onChange={handleFile}
                  />
                </label>
              ) : (
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-violet-200 bg-violet-50/50">
                  <Upload className="w-4 h-4 text-violet-700 shrink-0" />
                  <span className="text-sm truncate flex-1">{form.file.name}</span>
                  {typeof form.file.size === 'number' && <span className="font-mono text-xs text-zinc-500">{Math.round(form.file.size / 1024)} ko</span>}
                  <button type="button" disabled={parsing || submitting} onClick={removeFile} aria-label="Retirer le fichier" className="p-1 rounded hover:bg-rose-100 disabled:opacity-50">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
          {fileError && (
            <div role="alert" className="mt-2 text-sm flex items-start gap-1.5 text-rose-600">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {fileError}
            </div>
          )}
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Quantité" htmlFor="print-quantity">
            <div className="flex">
              <button type="button"
                onClick={() => update('quantity', Math.max(1, form.quantity - 1))}
                className="btn-icon rounded-r-none border-r-0" aria-label="Réduire la quantité">−</button>
              <input
                id="print-quantity"
                type="number" min="1"
                value={form.quantity}
                onChange={(e) => update('quantity', Math.max(1, parseInt(e.target.value) || 1))}
                className="field text-center font-mono rounded-none"
                style={{ width: '70px' }}
              />
              <button type="button"
                onClick={() => update('quantity', form.quantity + 1)}
                className="btn-icon rounded-l-none border-l-0" aria-label="Augmenter la quantité">+</button>
            </div>
          </Field>

          <Field label="Matériau" htmlFor="print-material" className="sm:col-span-2"
            hint={`Filament : ${formatEuros(filamentRate(effectivePricing, form.material))} / kg`}>
            <select
              id="print-material"
              className="field"
              value={form.material}
              onChange={(e) => update('material', e.target.value)}
            >
              {Object.entries(MATERIALS).map(([key, m]) => (
                <option key={key} value={key}>{m.name}</option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Couleurs">
          <ColorPicker
            mode={form.colorType}
            mono={form.color}
            multi={form.colors}
            availableColors={stockColors ? stockColors[form.material] ?? [] : null}
            onChangeMode={(m) => update('colorType', m)}
            onChangeMono={(c) => update('color', c)}
            onChangeMulti={(cs) => update('colors', cs)}
          />
        </Field>

        {/* Estimation du prix : seulement si un fichier la permet. Sans fichier,
            le propriétaire annonce le prix à la validation. */}
        {(parsing || estimate) && <Field
          label="Estimation du prix"
          hint={estimate
            ? (printStats
              ? 'Temps et poids réels lus dans le G-code (1 exemplaire × quantité)'
              : 'Estimation indicative, le prix définitif est annoncé à la validation')
            : undefined}
        >
          {parsing ? (
            <div className="rounded-xl border border-dashed border-violet-200 bg-violet-50/50 p-4 text-sm text-violet-700 flex items-center gap-2">
              <Sparkles className="w-4 h-4 animate-pulse" />
              Analyse du fichier en cours…
            </div>
          ) : estimate ? (
            <PriceEstimator estimate={estimate} format={printStats ? 'gcode' : stlFormat} />
          ) : null}
          {printStats && !printStats.attached && (
            <div className="mt-2 flex items-center gap-2 text-xs text-zinc-600">
              <span className="truncate">Estimation issue de {printStats.fileName} (non joint)</span>
              <button type="button" onClick={removeFile} className="p-1 rounded hover:bg-rose-100" title="Retirer l'estimation">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </Field>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Prénom" htmlFor="print-first-name" required>
            <input id="print-first-name" className="field" autoComplete="given-name" required pattern={NON_BLANK} value={form.firstName} onChange={(e) => update('firstName', e.target.value)} />
          </Field>
          <Field label="Nom" htmlFor="print-last-name" required>
            <input id="print-last-name" className="field" autoComplete="family-name" required pattern={NON_BLANK} value={form.lastName} onChange={(e) => update('lastName', e.target.value)} />
          </Field>
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={submitting || parsing} className="btn btn-primary">
            <Send className="w-4 h-4" aria-hidden="true" /> {submitting ? 'Envoi en cours…' : 'Envoyer la demande'}
          </button>
        </div>
      </form>
    </div>
  );
}
