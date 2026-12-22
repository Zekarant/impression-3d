// Point d’entrée des deux modes de persistance.
import { isFirebaseEnabled } from '../firebase/config';
import { firestoreActivity } from './storage/firestore-activity';
import { firestoreConfig } from './storage/firestore-config';
import { firestoreFiles } from './storage/firestore-files';
import { firestoreMaintenance } from './storage/firestore-migrations';
import { firestorePublications } from './storage/firestore-publications';
import { firestoreRequests } from './storage/firestore-requests';
import { firestoreStock } from './storage/firestore-stock';
import { localBackend } from './storage/local';

export { MAX_MESSAGE_LENGTH } from './storage/firestore-activity';

const firestoreBackend = {
  ...firestoreConfig,
  ...firestoreRequests,
  ...firestoreActivity,
  ...firestorePublications,
  ...firestoreMaintenance,
  ...firestoreFiles,
  ...firestoreStock,
};

export const storage = isFirebaseEnabled ? firestoreBackend : localBackend;
export const backendName = isFirebaseEnabled ? 'cloud' : 'local';
