import { getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';

const configModules = import.meta.glob<{ default?: FirebaseOptions }>(
  '/firebase-applet-config.json',
  { eager: true },
);
const fileConfig = configModules['/firebase-applet-config.json']?.default;

const resolvedConfig: FirebaseOptions = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || fileConfig?.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || fileConfig?.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || fileConfig?.projectId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || fileConfig?.appId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || fileConfig?.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || fileConfig?.messagingSenderId,
};

const googleDisabled = import.meta.env.VITE_ENABLE_GOOGLE_AUTH === 'false';
const hasConfig =
  !googleDisabled &&
  Boolean(resolvedConfig.apiKey && resolvedConfig.projectId && resolvedConfig.appId);

let clientAuth: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (hasConfig) {
  try {
    const app = getApps().length ? getApps()[0] : initializeApp(resolvedConfig);
    clientAuth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
  } catch {
    clientAuth = null;
    googleProvider = null;
  }
}

export const auth = clientAuth;
export const googleAuthProvider = googleProvider;
export const isFirebaseConfigured = Boolean(clientAuth && googleProvider);

