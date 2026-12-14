import { doc, onSnapshot, orderBy, query, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { messagesRef, notificationDeliveryRef, requestRef, statusHistoryRef } from './firestore-refs';

export const MAX_MESSAGE_LENGTH = 1000;

export const firestoreActivity = {
  subscribeStatusHistory(id, onChange, onError) {
    return onSnapshot(query(statusHistoryRef(id), orderBy('changedAt', 'desc')), (snapshot) => {
      onChange(snapshot.docs.map(entry => {
        const { changedAt, ...data } = entry.data();
        return { ...data, id: entry.id, changedAt: changedAt?.toMillis() ?? null };
      }));
    }, onError);
  },

  subscribeNotificationDelivery(id, onChange, onError) {
    return onSnapshot(query(notificationDeliveryRef(id), orderBy('attemptedAt', 'desc')), (snapshot) => {
      onChange(snapshot.docs.map(entry => {
        const { attemptedAt, ...data } = entry.data();
        return { ...data, id: entry.id, attemptedAt: attemptedAt.toMillis() };
      }));
    }, onError);
  },

  subscribeMessages(id, onChange, onError) {
    return onSnapshot(query(messagesRef(id), orderBy('sentAt')), (snapshot) => {
      onChange(snapshot.docs.map(message => {
        const { role, text, sentAt } = message.data({ serverTimestamps: 'estimate' });
        return { id: message.id, role, text, sentAt: sentAt?.toMillis() ?? null };
      }));
    }, onError);
  },

  sendMessage(id, role, text) {
    const body = text.trim();
    if (!body || body.length > MAX_MESSAGE_LENGTH) {
      throw new Error('Le message doit contenir entre 1 et 1 000 caractères.');
    }
    const message = doc(messagesRef(id));
    const batch = writeBatch(db);
    batch.set(message, { role, text: body, sentAt: serverTimestamp() });
    batch.update(requestRef(id), { lastMessage: { id: message.id, role, sentAt: serverTimestamp() } });
    return batch.commit();
  },
};
