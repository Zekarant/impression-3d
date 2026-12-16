// Configuration Firebase — lue depuis les variables d'environnement Vite.
// Voir .env.example pour les valeurs attendues.
//
// Si VITE_FIREBASE_API_KEY n'est pas défini, l'app bascule en mode local
// (localStorage) sans erreur : pratique en dev avant d'avoir créé le projet.

import { initializeApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const config = {
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId:             import.meta.env.VITE_FIREBASE_APP_ID,
};

// Clé de site reCAPTCHA Enterprise (publique). Sans elle, App Check reste éteint.
const appCheckSiteKey = import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY;

export const isFirebaseEnabled = Boolean(config.apiKey && config.projectId);

let app = null;
let appCheck = null;
let auth = null;
let db = null;
let googleProvider = null;

if (isFirebaseEnabled) {
  app = initializeApp(config);
  if (appCheckSiteKey) {
    // En développement local, un jeton de debug (enregistré dans la console
    // Firebase) remplace reCAPTCHA. Ce bloc disparaît du build de production.
    if (import.meta.env.DEV) {
      self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN || true;
    }
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }
  auth = getAuth(app);
  db = getFirestore(app);
  googleProvider = new GoogleAuthProvider();
}

// En-tête App Check à joindre aux appels vers les routes api/ : elles le
// transmettent à Firestore, qui le vérifie quand l'application est imposée.
export async function appCheckHeaders() {
  if (!appCheck) return {};
  try {
    const { token } = await getToken(appCheck);
    return { 'X-Firebase-AppCheck': token };
  } catch {
    return {};
  }
}

export { app, auth, db, googleProvider };
