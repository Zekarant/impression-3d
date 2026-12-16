import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Send } from 'lucide-react';
import { DEFAULT_COLOR } from '../../constants/colors';
import { DEFAULT_MATERIAL, MATERIALS, materialDensity } from '../../constants/materials';
import { VIEW_LINKS } from '../../constants/views';
import { parseModel } from '../../lib/model-parser';
import { parseGcode } from '../../lib/gcode-parser';
import { safeModelLink } from '../../lib/model-links';
import { estimatePrice, estimatePriceFromPrint, DEFAULT_PRICING } from '../../lib/pricing';
import { MAX_REQUEST_FILE_BYTES } from '../../lib/request-edits';
import { repeatRequestId } from '../../lib/print-recipe';
import { cls } from '../../lib/utils';
import SubmissionPiece from './SubmissionPiece';
import SubmissionSettings from './SubmissionSettings';
import SubmissionReview from './SubmissionReview';
import PromotionNotice from './PromotionNotice';
import SectionHeader from '../ui/SectionHeader';

const isGcode = (file) => /\.(gcode|gco|g)$/i.test(file?.name || '');

const STEPS = ['Pièce', 'Réglages', 'Récapitulatif'];
const REVIEW_STEP = STEPS.length - 1;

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
    material: Object.hasOwn(MATERIALS, repeatSource.material) ? repeatSource.material : DEFAULT_MATERIAL,
    colorType: repeatSource.colorType === 'multi' ? 'multi' : 'mono',
    color: repeatSource.color ?? DEFAULT_COLOR,
    colors: Array.isArray(repeatSource.colors) ? repeatSource.colors : [],
    link: repeatSource.link ?? '',
    file: repeatSource.file ?? null,
  };
};

export default function SubmissionForm({ onSubmit, pricing, promotions, stockColors, user, repeatSource }) {
  const [form, setForm] = useState(() => initialForm(user, repeatSource));
  // Une photo de la galerie ne donne qu'un nom et une description : on part du début.
  const fromGallery = repeatSource?.fromGallery === true;
  const unavailableMaterial = repeatSource && !fromGallery && !Object.hasOwn(MATERIALS, repeatSource.material);
  const [step, setStep] = useState(() => {
    if (fromGallery || !repeatSource?.partName?.trim()) return 0;
    return unavailableMaterial ? 1 : REVIEW_STEP;
  });
  const [editingFromReview, setEditingFromReview] = useState(false);
  const [details, setDetails] = useState(() => ({
    link: Boolean(repeatSource?.link),
    description: Boolean(repeatSource?.description),
  }));
  const [fileError, setFileError] = useState('');
  const [invalidLink, setInvalidLink] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [volumeCm3, setVolumeCm3] = useState(() => repeatSource?.file ? repeatSource.volumeCm3 ?? null : null);
  const [stlFormat, setStlFormat] = useState(null);
  // Stats lues dans un G-code : { grams, hours, perFilament, fileName, attached }.
  // Plus fiables que le volume STL (temps et poids réels du slicer).
  const [printStats, setPrintStats] = useState(null);
  const headingRef = useRef(null);
  const focusStep = useRef(false);

  const update = (k, v) => {
    if (k === 'link') setInvalidLink(false);
    setForm(prev => ({ ...prev, [k]: v }));
  };
  const toggleDetail = name => setDetails(current => ({ ...current, [name]: !current[name] }));

  const goToStep = (next, fromReview = false) => {
    focusStep.current = true;
    setEditingFromReview(fromReview);
    setStep(next);
  };

  useEffect(() => {
    if (focusStep.current) {
      headingRef.current?.focus();
      focusStep.current = false;
    }
  }, [step]);

  // Recalcule l'estimation à chaque modification des réglages.
  const effectivePricing = pricing || DEFAULT_PRICING;
  // Priorité : G-code (réel) > volume du STL (approximation).
  const calculateEstimate = () => printStats
    ? estimatePriceFromPrint({ ...printStats, quantity: form.quantity, material: form.material }, effectivePricing)
    : volumeCm3
      ? estimatePrice(
          { volumeCm3, quantity: form.quantity, density: materialDensity(form.material), material: form.material },
          effectivePricing,
        )
      : null;
  const estimate = calculateEstimate();

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setFileError('');
    const tooBig = file.size > MAX_REQUEST_FILE_BYTES;

    // G-code : on lit temps et poids réels du slicer. Seuls les commentaires du
    // début et de la fin sont lus, donc même un fichier de 100 Mo est analysé
    // instantanément. Au-delà de 10 Mo il ne peut pas être joint : on garde
    // l'estimation et on le signale.
    if (isGcode(file)) {
      setParsing(true);
      const stats = await parseGcode(file, { defaultDensity: materialDensity(form.material) || undefined });
      setParsing(false);
      if (stats) {
        setPrintStats({
          grams: stats.grams, hours: stats.hours, perFilament: stats.perFilament,
          fileName: file.name, attached: !tooBig,
        });
      } else if (!tooBig) {
        setPrintStats(null);
        setFileError("Aucune donnée de temps ou de poids trouvée dans ce G-code (estimation indisponible).");
      }
      if (tooBig) {
        setFileError(
          stats
            ? `Ce G-code dépasse 10 Mo : il ne sera pas joint, mais son estimation (${stats.grams.toFixed(0)} g, ${stats.hours.toFixed(1)} h) est conservée. Ajoute le STL ou un lien pour que le propriétaire ait le modèle.`
            : "Le fichier dépasse 10 Mo. Utilise plutôt un lien (MakerWorld, Drive…).",
        );
      } else {
        setVolumeCm3(null);
        setStlFormat(null);
        update('file', file);
      }
      return;
    }

    if (tooBig) {
      setFileError("Le fichier dépasse 10 Mo. Utilise plutôt un lien (MakerWorld, Drive…).");
      return;
    }

    // On conserve l'objet File tel quel : il sera découpé et stocké dans la
    // collection Firestore `files` au moment de la soumission (jamais en base64
    // dans le document de la file).
    update('file', file);
    setVolumeCm3(null);
    setStlFormat(null);
    setPrintStats(current => current?.attached ? null : current);

    // Le fichier reste joint si le volume ne peut pas être calculé.
    const isModel = /\.(stl|3mf)$/i.test(file.name);
    if (isModel) {
      setParsing(true);
      const result = await parseModel(file);
      setParsing(false);
      if (result && result.volumeCm3 > 0) {
        setVolumeCm3(result.volumeCm3);
        setStlFormat(result.format);
      } else {
        setFileError("Le volume n'a pas pu être calculé depuis ce fichier (estimation indisponible), mais tu peux quand même envoyer la demande.");
      }
    }
  };

  const removeFile = () => {
    update('file', null);
    setVolumeCm3(null);
    setStlFormat(null);
    setPrintStats(current => current?.attached ? null : current);
    setFileError('');
  };

  const removePrintStats = () => {
    setPrintStats(null);
    setFileError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || parsing) return;
    const link = safeModelLink(form.link);
    if (form.link.trim() && !link) {
      setInvalidLink(true);
      setDetails(current => ({ ...current, link: true }));
      if (step !== 0) goToStep(0);
      return;
    }
    if (step < REVIEW_STEP) {
      goToStep(editingFromReview ? REVIEW_STEP : step + 1);
      return;
    }

    const estimate = calculateEstimate();
    const repeatOf = repeatRequestId(repeatSource);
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
      link: link ?? '',
      file: form.file,
      estimate: estimate ? {
        total: estimate.total,
        grams: estimate.grams,
        hours: estimate.hours,
        source: estimate.source || 'volume',
        ...(estimate.promotion && { promotion: estimate.promotion }),
        // Poids par filament (multi-couleurs), pour un futur décompte des bobines.
        perFilament: printStats?.perFilament || null,
      } : null,
      volumeCm3,
      ownerUid: user?.uid || null,
      ownerEmail: user?.email || null,
      ...(repeatOf && { repeatOf }),
    };
    setSubmitting(true);
    try {
      await onSubmit(request);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <SectionHeader title="Nouvelle demande">
        <PromotionNotice promotions={promotions} />
        {repeatSource && <p className="mt-2 text-sm text-stone-700">{fromGallery
          ? 'Demande inspirée d’une pièce de la galerie. Joins le fichier du modèle si tu l’as, ou décris ce que tu veux changer.'
          : unavailableMaterial
            ? 'Le matériau d’origine est indisponible. Choisis du PLA ou du PETG pour cette nouvelle demande.'
            : 'Les réglages de la pièce d’origine sont repris. Tu recevras un nouveau devis.'}</p>}
      </SectionHeader>

      <ol aria-label="Progression de la demande" className="mb-5 grid grid-cols-3 gap-1.5 sm:gap-3">
        {STEPS.map((label, index) => (
          <li key={label} aria-current={index === step ? 'step' : undefined}
            className={cls(
              'flex min-h-11 items-center gap-1 border-b-2 pb-2 text-[11px] font-medium sm:gap-2 sm:text-sm',
              index === step ? 'border-[var(--brand-solid)] text-violet-900' : 'border-stone-200 text-stone-600',
            )}>
            <span className={cls(
              'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs sm:size-6',
              index === step ? 'bg-[var(--brand-solid)] text-white' : 'bg-stone-100',
            )} aria-hidden="true">
              {index < step ? <Check size={13} /> : index + 1}
            </span>
            {label}
          </li>
        ))}
      </ol>

      <form className="card space-y-5 p-4 sm:p-7" onSubmit={handleSubmit} aria-labelledby="submission-step-title">
        <div>
          <p className="text-sm font-medium text-violet-800">Étape {step + 1} sur {STEPS.length}</p>
          <h2 id="submission-step-title" ref={headingRef} tabIndex={-1}
            className="atelier-display scroll-mt-24 text-2xl font-semibold focus:outline-none">
            {STEPS[step]}
          </h2>
        </div>

        {step === 0 && (
          <SubmissionPiece form={form} update={update} details={details} onToggleDetail={toggleDetail}
            onFile={handleFile} onRemoveFile={removeFile} onRemovePrintStats={removePrintStats}
            fileError={fileError} invalidLink={invalidLink} parsing={parsing} printStats={printStats} />
        )}
        {step === 1 && <SubmissionSettings form={form} update={update} pricing={effectivePricing} stockColors={stockColors} />}
        {step === REVIEW_STEP && (
          <SubmissionReview form={form} update={update} onEdit={index => goToStep(index, true)}
            estimate={estimate} format={printStats ? 'gcode' : stlFormat} submitting={submitting} />
        )}

        {(step === 0 || step === REVIEW_STEP) && (
          <p className="text-sm text-stone-600">
            Colin utilise tes coordonnées et ton modèle pour préparer le devis et suivre ton impression.{' '}
            <a className="underline underline-offset-2" href={VIEW_LINKS.privacy} target="_blank" rel="noopener">
              Confidentialité (nouvel onglet)
            </a>
          </p>
        )}

        {step === REVIEW_STEP && <p className="text-sm text-stone-600">Tu pourras consulter le devis avant de confirmer une commande payante.</p>}

        <div className="flex flex-col gap-2 border-t border-stone-200 pt-4 sm:flex-row sm:justify-end">
          {step > 0 && !editingFromReview && (
            <button type="button" className="btn btn-secondary min-h-11" disabled={parsing || submitting}
              onClick={() => goToStep(step - 1)}>
              <ArrowLeft size={17} aria-hidden="true" /> Retour
            </button>
          )}
          <button type="submit" className="btn btn-primary min-h-11" disabled={parsing || submitting}>
            {step === REVIEW_STEP ? (
              <><Send size={17} aria-hidden="true" /> {submitting ? 'Envoi en cours…' : 'Envoyer la demande'}</>
            ) : (
              <>{editingFromReview ? 'Retour au récapitulatif' : 'Continuer'} <ArrowRight size={17} aria-hidden="true" /></>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
