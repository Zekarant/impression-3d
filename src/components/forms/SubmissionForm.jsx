import { useState, useRef } from 'react';
import { Plus, Upload, X, AlertCircle, Link2, Sparkles } from 'lucide-react';
import { DEFAULT_COLOR } from '../../constants/colors';
import { MATERIALS, DEFAULT_MATERIAL, materialDensity } from '../../constants/materials';
import { parseModel } from '../../lib/model-parser';
import { estimatePrice, DEFAULT_PRICING } from '../../lib/pricing';
import Field from '../ui/Field';
import SectionHeader from '../ui/SectionHeader';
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

const initialForm = (user) => {
  if (!user) return EMPTY_FORM;
  const [first, last] = splitDisplayName(user.displayName);
  return { ...EMPTY_FORM, firstName: first, lastName: last };
};

export default function SubmissionForm({ onSubmit, pricing, user }) {
  const [form, setForm] = useState(() => initialForm(user));
  const [fileError, setFileError] = useState('');
  const [parsing, setParsing] = useState(false);
  const [volumeCm3, setVolumeCm3] = useState(null);
  const [stlFormat, setStlFormat] = useState(null);
  const fileInputRef = useRef(null);

  const update = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  // Recalcule l'estimation à chaque fois que le volume, la quantité ou les
  // tarifs admin changent. L'estimation est mémorisée dans le state local.
  const effectivePricing = pricing || DEFAULT_PRICING;
  const estimate = volumeCm3
    ? estimatePrice(
        { volumeCm3, quantity: form.quantity, density: materialDensity(form.material) },
        effectivePricing,
      )
    : null;

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError('');
    setVolumeCm3(null);
    setStlFormat(null);

    if (file.size > 10 * 1024 * 1024) {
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
    setFileError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Si on change la quantité, l'estimation se met à jour automatiquement
  // via le calcul ci-dessus. Pas besoin d'effet supplémentaire.

  const canSubmit = form.firstName.trim() && form.lastName.trim() && form.partName.trim();

  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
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
      } : null,
      volumeCm3,
      ownerUid: user?.uid || null,
      ownerEmail: user?.email || null,
    });
    setForm(initialForm(user));
    setVolumeCm3(null);
    setStlFormat(null);
    setFileError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div>
      <SectionHeader
        eyebrow="/ Formulaire de commande"
        title="Nouvelle demande"
        desc="Renseigne quelques infos pour rejoindre la file d'attente. Si tu joins un STL, le prix sera estimé automatiquement."
      />

      <div className="card p-5 sm:p-7 space-y-5">
        <Field label="Identité" required>
          <div className="grid grid-cols-2 gap-3">
            <input className="field" placeholder="Prénom" value={form.firstName} onChange={(e) => update('firstName', e.target.value)} />
            <input className="field" placeholder="Nom"    value={form.lastName}  onChange={(e) => update('lastName', e.target.value)} />
          </div>
        </Field>

        <Field label="Pièce à imprimer" required hint="Un nom court qui te permettra de la retrouver">
          <input
            className="field"
            placeholder="Ex: Support de téléphone, engrenage…"
            value={form.partName}
            onChange={(e) => update('partName', e.target.value)}
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Quantité">
            <div className="flex">
              <button type="button"
                onClick={() => update('quantity', Math.max(1, form.quantity - 1))}
                className="btn-icon rounded-r-none border-r-0">−</button>
              <input
                type="number" min="1"
                value={form.quantity}
                onChange={(e) => update('quantity', Math.max(1, parseInt(e.target.value) || 1))}
                className="field text-center font-mono rounded-none"
                style={{ width: '70px' }}
              />
              <button type="button"
                onClick={() => update('quantity', form.quantity + 1)}
                className="btn-icon rounded-l-none border-l-0">+</button>
            </div>
          </Field>

          <Field label="Type d'impression" className="sm:col-span-2">
            <ColorPicker
              mode={form.colorType}
              mono={form.color}
              multi={form.colors}
              onChangeMode={(m) => update('colorType', m)}
              onChangeMono={(c) => update('color', c)}
              onChangeMulti={(cs) => update('colors', cs)}
            />
          </Field>
        </div>

        <Field label="Matériau" hint="Sert à affiner l'estimation du poids (densité du filament)">
          <select
            className="field"
            value={form.material}
            onChange={(e) => update('material', e.target.value)}
          >
            {Object.entries(MATERIALS).map(([key, m]) => (
              <option key={key} value={key}>{m.name}</option>
            ))}
          </select>
        </Field>

        <Field label="Description / contexte" hint="Dimensions, usage, contraintes particulières…">
          <textarea
            className="field" rows={3}
            placeholder="Ex: 80 × 40 mm, doit supporter 500 g, idéalement en PETG…"
            value={form.description}
            onChange={(e) => update('description', e.target.value)}
          />
        </Field>

        <Field label="Fichier ou lien" hint="STL/3MF (max 10 Mo) OU lien MakerWorld / Printables / Thingiverse">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Link2 className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                className="field pl-9"
                placeholder="https://makerworld.com/…"
                value={form.link}
                onChange={(e) => update('link', e.target.value)}
              />
            </div>
            <div>
              {!form.file ? (
                <label className="btn btn-secondary w-full cursor-pointer">
                  <Upload className="w-4 h-4" />
                  CHOISIR UN FICHIER
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".stl,.3mf,.obj,.gcode,.zip"
                    className="hidden"
                    onChange={handleFile}
                  />
                </label>
              ) : (
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-violet-200 bg-violet-50/50">
                  <Upload className="w-4 h-4 text-violet-700 shrink-0" />
                  <span className="text-sm truncate flex-1">{form.file.name}</span>
                  <span className="font-mono text-xs text-zinc-500">{Math.round(form.file.size / 1024)} ko</span>
                  <button type="button" onClick={removeFile} className="p-1 rounded hover:bg-rose-100">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
          {fileError && (
            <div className="mt-2 text-sm flex items-start gap-1.5 text-rose-600">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {fileError}
            </div>
          )}
        </Field>

        {/* Estimation prix (apparait si STL parsé) */}
        {(parsing || estimate || form.file) && (
          <Field label="Estimation du prix" hint="Calcul automatique à partir du volume du STL">
            {parsing ? (
              <div className="rounded-xl border border-dashed border-violet-200 bg-violet-50/50 p-4 text-sm text-violet-700 flex items-center gap-2">
                <Sparkles className="w-4 h-4 animate-pulse" />
                Analyse du fichier en cours…
              </div>
            ) : (
              <PriceEstimator estimate={estimate} format={stlFormat} />
            )}
          </Field>
        )}

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button onClick={handleSubmit} disabled={!canSubmit} className="btn btn-primary">
            <Plus className="w-4 h-4" /> AJOUTER À LA FILE
          </button>
          {!canSubmit && (
            <span className="text-xs text-zinc-500">→ Prénom, nom et nom de pièce sont obligatoires</span>
          )}
        </div>
      </div>
    </div>
  );
}
