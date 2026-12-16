import { collection, doc } from 'firebase/firestore';
import { db } from '../../firebase/config';

export const BATCH_LIMIT = 400; // marge sous la limite de 500 opérations par batch

export const requestRef = (id) => doc(db, 'requests', id);
export const publicQueueRef = (id) => doc(db, 'publicQueue', id);
export const photoRef = (id) => doc(db, 'requests', id, 'photos', 'completion');
export const messagesRef = (id) => collection(db, 'requests', id, 'messages');
export const statusHistoryRef = (id) => collection(db, 'requests', id, 'statusHistory');
export const notificationDeliveryRef = (id) => collection(db, 'requests', id, 'notificationDelivery');
export const ownerAlertsRef = (id) => collection(db, 'requests', id, 'ownerAlerts');
export const printRecipeRef = (id) => doc(db, 'requests', id, 'printRecipes', 'settings');
export const feedbackRef = (id) => doc(db, 'requests', id, 'feedback', 'print');
export const publicReviewRef = (id) => doc(db, 'publicReviews', id);
export const galleryPhotoRef = (id) => doc(db, 'galleryPhotos', id);
