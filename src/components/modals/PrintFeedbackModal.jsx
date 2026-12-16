import { useEffect, useId, useState } from 'react';
import { Star } from 'lucide-react';
import { MAX_FEEDBACK_LENGTH } from '../../lib/feedback';
import { buildGalleryText, galleryPhotosFromCompletion, MAX_GALLERY_DESCRIPTION, MAX_GALLERY_TITLE } from '../../lib/gallery';
import { loadCompletionPhoto } from '../../lib/completion-photo';
import { hasPhotoConsent } from '../../lib/completion-photo-access';
import { storage } from '../../lib/storage';
import { notifyRequestEvent } from '../../lib/webhook';
import { auth } from '../../firebase/config';
import { formatDate } from '../../lib/utils';
import Field from '../ui/Field';
import Modal from '../ui/Modal';
import CompletionPhoto from '../request/CompletionPhoto';

const SCORES = [1, 2, 3, 4, 5];

export default function PrintFeedbackModal({ request, readOnly = false, canPublish = false, onClose }) {
  const fieldId = useId();
  const [feedback, setFeedback] = useState(undefined);
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [shareConsent, setShareConsent] = useState(false);
  const [consentVersion, setConsentVersion] = useState(undefined);
  const [galleryDraft, setGalleryDraft] = useState(null);
  const [galleryState, setGalleryState] = useState('idle'); // idle | saving | added | error | { message }
  const hasPhoto = request.hasCompletionPhoto === true;
  const photoVersion = request.completionPhotoVersion ?? null;
  const photoConsent = hasPhoto && consentVersion === photoVersion;
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState(false);

  useEffect(() => {
    let active = true;
    storage.loadFeedback(request.id).then(result => {
      if (!active) return;
      setFeedback(result);
      setEditing(!readOnly && result === null);
    }, () => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [request.id, readOnly]);

  const edit = () => {
    setRating(feedback.rating);
    setComment(feedback.comment);
    setShareConsent(feedback.shareConsent);
    setConsentVersion(hasPhotoConsent(request, feedback) ? photoVersion : undefined);
    setSaved(false);
    setSaveError(false);
    setEditing(true);
  };

  const submit = async event => {
    event.preventDefault();
    if (readOnly || !editing || saving || !rating) return;
    setSaving(true);
    setSaveError(false);
    try {
      const written = await storage.saveFeedback(request.id, rating, comment, shareConsent, photoConsent, photoVersion);
      setFeedback({ ...written, updatedAt: Date.now() });
      auth?.currentUser?.getIdToken()
        .then(token => notifyRequestEvent(token, request.id, 'feedback'))
        .catch(error => console.warn('Notification du retour impossible :', error));
      setEditing(false);
      setSaved(true);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  const photoApproved = hasPhotoConsent(request, feedback);
  const canAddToGallery = canPublish && photoApproved;

  const addToGallery = async event => {
    event.preventDefault();
    if (!canAddToGallery || galleryState === 'saving') return;
    setGalleryState('saving');
    try {
      const text = buildGalleryText(galleryDraft.title, galleryDraft.description);
      const photos = await galleryPhotosFromCompletion(await loadCompletionPhoto(request.id, photoVersion));
      await storage.addGalleryItem(text, photos, { id: request.id, version: photoVersion });
      setGalleryDraft(null);
      setGalleryState('added');
    } catch (error) {
      console.error('Ajout à la galerie impossible :', error);
      setGalleryState(error instanceof RangeError ? { message: error.message } : 'error');
    }
  };

  const togglePublished = async () => {
    if (!canPublish || publishing) return;
    setPublishing(true);
    setPublishError(false);
    try {
      // Masquer est définitif : l'avis ne revient pas si son auteur le modifie.
      await storage.setReviewHidden(request.id, feedback.published);
      setFeedback(current => ({ ...current, published: !current.published }));
    } catch {
      setPublishError(true);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <Modal onClose={saving ? undefined : onClose} labelledBy={`${fieldId}-title`}>
      <header className="mb-4">
        <h2 id={`${fieldId}-title`} className="atelier-display text-2xl font-semibold">Retour sur l’impression</h2>
        <p className="text-sm text-stone-600">{request.partName}</p>
      </header>

      {loadError ? (
        <p role="alert" className="text-sm text-rose-700">Impossible de charger le retour. Ferme cette fenêtre et réessaie.</p>
      ) : feedback === undefined ? (
        <p role="status" className="text-sm text-stone-600">Chargement du retour…</p>
      ) : editing ? (
        <form className="space-y-4" onSubmit={submit}>
          <p className="text-sm text-stone-600">Ta note sera affichée sur la page d’accueil, sans ton nom. Ton commentaire reste entre toi et le propriétaire du site, sauf si tu acceptes qu’il soit affiché ci-dessous.</p>
          <fieldset disabled={saving}>
            <legend className="mb-2 text-sm font-semibold">Ta note sur 5</legend>
            <div className="grid grid-cols-5 gap-1.5">
              {SCORES.map(score => (
                <label key={score} className="cursor-pointer">
                  <input type="radio" name={`${fieldId}-rating`} className="peer sr-only" value={score}
                    checked={rating === score} onChange={() => setRating(score)} required />
                  <span className="flex min-h-11 items-center justify-center gap-1 rounded-lg border border-stone-200 text-sm font-medium hover:bg-violet-50 peer-checked:border-violet-700 peer-checked:bg-violet-700 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-violet-700">
                    <Star size={15} aria-hidden="true" />
                    {score}<span className="sr-only"> sur 5</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Commentaire (facultatif)" htmlFor={`${fieldId}-comment`}>
            <textarea id={`${fieldId}-comment`} className="field" rows={4} maxLength={MAX_FEEDBACK_LENGTH}
              placeholder="Que penses-tu du résultat ?" value={comment} disabled={saving} onChange={event => setComment(event.target.value)} />
          </Field>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-violet-700" checked={shareConsent} disabled={saving}
              onChange={event => setShareConsent(event.target.checked)} />
            <span>J’accepte que mon commentaire soit aussi affiché sans mon nom sur la page d’accueil.</span>
          </label>
          {hasPhoto && (
            <div className="space-y-2">
              <CompletionPhoto key={photoVersion ?? 'legacy'} requestId={request.id} version={photoVersion} />
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 size-4 accent-violet-700" checked={photoConsent} disabled={saving}
                  onChange={event => setConsentVersion(event.target.checked ? photoVersion : undefined)} />
                <span>J’accepte que cette photo de ma pièce soit ajoutée à la galerie du site, sans mon nom.</span>
              </label>
            </div>
          )}
          {saveError && <p role="alert" className="text-sm text-rose-700">Le retour n’a pas pu être enregistré. Réessaie.</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>Fermer</button>
            <button type="submit" className="btn btn-primary" disabled={saving || !rating}>
              {saving ? 'Enregistrement…' : 'Enregistrer mon retour'}
            </button>
          </div>
        </form>
      ) : feedback ? (
        <>
          <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-semibold text-violet-950">
                <Star size={17} aria-hidden="true" /> {feedback.rating} sur 5
              </p>
              {feedback.updatedAt && <time dateTime={new Date(feedback.updatedAt).toISOString()} className="text-xs text-stone-600">
                {formatDate(feedback.updatedAt, { day: 'numeric', month: 'long', year: 'numeric' })}
              </time>}
            </div>
            {feedback.comment && <p className="whitespace-pre-wrap text-sm text-stone-800 [overflow-wrap:anywhere]">{feedback.comment}</p>}
          </div>
          <p className="mt-2 text-sm text-stone-600">
            {feedback.published ? 'Affiché sur l’accueil' : 'Pas affiché sur l’accueil'}
            {feedback.shareConsent ? ', commentaire compris.' : ' (note seule : affichage du commentaire non accepté).'}
            {canPublish && !feedback.published && request.reviewHidden && ' Masqué par toi : il ne revient pas sur l’accueil si son auteur le modifie.'}
          </p>
          {hasPhoto && (
            <p className="mt-1 text-sm text-stone-600">
              {photoApproved ? 'Ajout de cette photo à la galerie accepté.' : 'Cette photo reste privée.'}
            </p>
          )}
          {canAddToGallery && galleryDraft && (
            <form className="mt-3 space-y-3 rounded-xl border border-stone-200 p-3" onSubmit={addToGallery}>
              <Field label="Titre" htmlFor={`${fieldId}-gallery-title`}>
                <input id={`${fieldId}-gallery-title`} className="field" required maxLength={MAX_GALLERY_TITLE}
                  value={galleryDraft.title} disabled={galleryState === 'saving'}
                  onChange={event => setGalleryDraft(draft => ({ ...draft, title: event.target.value }))} />
              </Field>
              <Field label="Description (facultative)" htmlFor={`${fieldId}-gallery-description`}>
                <textarea id={`${fieldId}-gallery-description`} className="field" rows={3} maxLength={MAX_GALLERY_DESCRIPTION}
                  value={galleryDraft.description} disabled={galleryState === 'saving'}
                  onChange={event => setGalleryDraft(draft => ({ ...draft, description: event.target.value }))} />
              </Field>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className="btn btn-ghost" disabled={galleryState === 'saving'} onClick={() => setGalleryDraft(null)}>Annuler</button>
                <button type="submit" className="btn btn-primary" disabled={galleryState === 'saving'}>
                  {galleryState === 'saving' ? 'Ajout…' : 'Ajouter à la galerie'}
                </button>
              </div>
            </form>
          )}
          {galleryState === 'added' && <p role="status" className="mt-2 text-sm text-emerald-800">Photo ajoutée à la galerie.</p>}
          {galleryState === 'error' && <p role="alert" className="mt-2 text-sm text-rose-700">La photo n’a pas pu être ajoutée à la galerie. Réessaie.</p>}
          {galleryState?.message && <p role="alert" className="mt-2 text-sm text-rose-700">{galleryState.message}</p>}
          {saved && <p role="status" className="mt-2 text-sm text-emerald-800">Retour enregistré.</p>}
          {publishError && <p role="alert" className="mt-2 text-sm text-rose-700">La publication n’a pas pu être modifiée. Réessaie.</p>}
        </>
      ) : (
        <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-600">Aucun retour pour cette impression.</p>
      )}
      {!editing && (
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {!readOnly && feedback && <button type="button" className="btn btn-secondary" onClick={edit}>Modifier mon retour</button>}
          {canAddToGallery && !galleryDraft && galleryState !== 'added' && (
            <button type="button" className="btn btn-secondary"
              onClick={() => { setGalleryState('idle'); setGalleryDraft({ title: request.partName ?? '', description: '' }); }}>
              Ajouter la photo à la galerie
            </button>
          )}
          {canPublish && feedback && (
            <button type="button" className={feedback.published ? 'btn btn-secondary' : 'btn btn-primary'} disabled={publishing} onClick={togglePublished}>
              {publishing ? 'Mise à jour…' : feedback.published ? 'Masquer de l’accueil' : 'Afficher sur l’accueil'}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose}>Fermer</button>
        </div>
      )}
    </Modal>
  );
}
