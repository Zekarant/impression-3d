import {
  average, collection, count, doc, getAggregateFromServer, getDoc, getDocFromServer, getDocsFromServer,
  onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import { canAttachCompletionPhoto, hasPhotoConsent } from '../completion-photo-access';
import { buildFeedback, buildPublicReview } from '../feedback';
import { buildGalleryText } from '../gallery';
import { feedbackRef, galleryPhotoRef, publicReviewRef, requestRef } from './firestore-refs';

export const firestorePublications = {
  // Ids, parmi `ids`, dont l'auteur a déjà laissé un retour (rappel d'avis).
  async withFeedback(ids) {
    const found = await Promise.all(ids.map(async id => (await getDocFromServer(feedbackRef(id))).exists() ? id : null));
    return new Set(found.filter(Boolean));
  },

  async loadFeedback(id) {
    const [snapshot, review] = await Promise.all([
      getDocFromServer(feedbackRef(id)), getDocFromServer(publicReviewRef(id)),
    ]);
    if (!snapshot.exists()) return null;
    const { rating, comment, updatedAt, shareConsent = false, photoConsent = false, photoConsentVersion } = snapshot.data();
    return { rating, comment, shareConsent, photoConsent, photoConsentVersion, published: review.exists(), updatedAt: updatedAt?.toMillis() ?? null };
  },

  // L'avis public suit le retour : la note toujours, le commentaire
  // seulement avec le consentement de l'auteur. Un avis masqué par le
  // propriétaire (`reviewHidden` sur la demande) n'est pas republié.
  async saveFeedback(id, rating, comment, shareConsent = false, photoConsent = false, photoVersion = null) {
    const feedback = buildFeedback(rating, comment, shareConsent, photoConsent);
    if (feedback.photoConsent && photoVersion !== null) feedback.photoConsentVersion = photoVersion;
    const hidden = (await getDocFromServer(requestRef(id))).data()?.reviewHidden === true;
    const batch = writeBatch(db);
    batch.set(feedbackRef(id), { ...feedback, updatedAt: serverTimestamp() });
    if (!hidden) batch.set(publicReviewRef(id), { ...buildPublicReview(feedback), publishedAt: serverTimestamp() });
    await batch.commit();
    return { ...feedback, published: !hidden };
  },

  async publishReview(id) {
    const snapshot = await getDocFromServer(feedbackRef(id));
    const review = buildPublicReview(snapshot.exists() ? snapshot.data() : null);
    await setDoc(publicReviewRef(id), { ...review, publishedAt: serverTimestamp() });
  },

  // Moyenne et nombre de notes publiées, calculés par Firestore (une lecture
  // par tranche de 1 000 avis, sans télécharger les avis eux-mêmes).
  async loadReviewSummary() {
    const snapshot = await getAggregateFromServer(collection(db, 'publicReviews'), {
      count: count(), average: average('rating'),
    });
    const { count: total, average: mean } = snapshot.data();
    return { count: total, average: total > 0 ? mean : null };
  },

  // Propriétaire : notes publiées et leur date (évolution dans les statistiques).
  async loadPublicReviewRatings() {
    const snapshot = await getDocsFromServer(collection(db, 'publicReviews'));
    return snapshot.docs.map(entry => ({
      rating: entry.data().rating, publishedAt: entry.data().publishedAt?.toMillis?.() ?? null,
    }));
  },

  // Propriétaire : publie les avis enregistrés avant la publication
  // automatique (ou restés sans copie publique), sauf ceux qu'il a masqués.
  async publishMissingReviews(requests) {
    let published = 0;
    for (const request of requests) {
      if (request.status !== 'picked_up' || request.reviewHidden === true) continue;
      const [feedback, review] = await Promise.all([
        getDocFromServer(feedbackRef(request.id)), getDocFromServer(publicReviewRef(request.id)),
      ]);
      if (!feedback.exists() || review.exists()) continue;
      await setDoc(publicReviewRef(request.id), { ...buildPublicReview(feedback.data()), publishedAt: serverTimestamp() });
      published += 1;
    }
    return published;
  },

  // Propriétaire : masque un avis pour de bon (même si son auteur le modifie),
  // ou le remet sur l'accueil.
  async setReviewHidden(id, hidden) {
    const batch = writeBatch(db);
    batch.update(requestRef(id), { reviewHidden: hidden });
    if (hidden) {
      batch.delete(publicReviewRef(id));
    } else {
      const snapshot = await getDocFromServer(feedbackRef(id));
      const review = buildPublicReview(snapshot.exists() ? snapshot.data() : null);
      batch.set(publicReviewRef(id), { ...review, publishedAt: serverTimestamp() });
    }
    await batch.commit();
  },

  // ---- Galerie publique (vignette dans `gallery`, photo complète à part) ----

  subscribeGallery(onChange, onError) {
    return onSnapshot(query(collection(db, 'gallery'), orderBy('createdAt', 'desc')), (snapshot) => {
      onChange(snapshot.docs.map(entry => {
        const { title, description, thumb, createdAt } = entry.data({ serverTimestamps: 'estimate' });
        return { id: entry.id, title, description, thumb, createdAt: createdAt?.toMillis() ?? null };
      }));
    }, onError);
  },

  async loadGalleryPhoto(id) {
    const image = (await getDoc(galleryPhotoRef(id))).data()?.image;
    if (typeof image !== 'string') throw new Error('Photo introuvable.');
    return image;
  },

  async addGalleryItem({ title, description }, { thumb, image }, completion) {
    const text = buildGalleryText(title, description);
    const ref = doc(collection(db, 'gallery'));
    const write = writer => {
      writer.set(ref, { ...text, thumb, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      writer.set(galleryPhotoRef(ref.id), { image });
    };
    if (completion) {
      await runTransaction(db, async transaction => {
        const [request, feedback] = await Promise.all([
          transaction.get(requestRef(completion.id)), transaction.get(feedbackRef(completion.id)),
        ]);
        const current = request.data();
        if (!canAttachCompletionPhoto(current) || !hasPhotoConsent(current, feedback.data())
          || (current.completionPhotoVersion ?? null) !== completion.version) {
          throw new Error('Le demandeur doit donner son accord pour cette photo.');
        }
        write(transaction);
      });
    } else {
      const batch = writeBatch(db);
      write(batch);
      await batch.commit();
    }
    return ref.id;
  },

  updateGalleryItem(id, { title, description }) {
    return updateDoc(doc(db, 'gallery', id), { ...buildGalleryText(title, description), updatedAt: serverTimestamp() });
  },

  deleteGalleryItem(id) {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'gallery', id));
    batch.delete(galleryPhotoRef(id));
    return batch.commit();
  },
};
