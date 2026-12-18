import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import type { ZitouniAndroidBridge } from './utils/printHelper';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
} from 'firebase/firestore';
import firebaseConfig from './firebase-user-config.json';

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId = firebaseConfig.firestoreDatabaseId || '(default)';
const isIframeContext = typeof window !== 'undefined' && window.self !== window.top;

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    app,
    {
      localCache: isIframeContext
        ? memoryLocalCache()
        : persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
      experimentalForceLongPolling: true,
    },
    firestoreDatabaseId
  );
} catch {
  firestoreInstance = getFirestore(app, firestoreDatabaseId);
}

export const db = firestoreInstance;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firestoreDatabaseId;
export const FIREBASE_WEB_CLIENT_ID = firebaseConfig.oAuthClientId || '';
export const FIREBASE_AUTH_DOMAINS_CONSOLE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;
export const FIREBASE_AUTH_PROVIDERS_CONSOLE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;
export const FIREBASE_ANDROID_SETTINGS_CONSOLE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/settings/general`;
export const FIREBASE_FIRESTORE_CONSOLE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore`;

function getAndroidBridge(): ZitouniAndroidBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { ZitouniAndroid?: ZitouniAndroidBridge }).ZitouniAndroid;
}

export function isNativeGoogleAuthAvailable(): boolean {
  const bridge = getAndroidBridge();
  return Boolean(
    bridge &&
      bridge.hasNativeGoogleSignIn?.() === '1' &&
      typeof bridge.startGoogleSignIn === 'function'
  );
}

export function getNativeAppSha1(): string {
  try {
    return getAndroidBridge()?.getAppSigningSha1?.() || '';
  } catch {
    return '';
  }
}

export function isAndroidSha1ErrorMessage(text?: string | null): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return lower.includes('sha-1') || lower.includes('developer_error') || lower.includes('code 10');
}

export function signOutNativeAndroidGoogle(): void {
  try {
    const bridge = getAndroidBridge();
    if (bridge?.signOutNativeGoogle) {
      bridge.signOutNativeGoogle(FIREBASE_WEB_CLIENT_ID);
    }
  } catch {
    // Non-blocking
  }
}

export async function signInWithNativeAndroidGoogle(): Promise<{
  ok: boolean;
  error?: string;
  code?: string;
  sha1?: string;
}> {
  const bridge = getAndroidBridge();
  if (!bridge || typeof bridge.startGoogleSignIn !== 'function') {
    return {
      ok: false,
      code: 'android/bridge-unavailable',
      error: 'Pont Google natif Android indisponible.',
    };
  }

  if (!FIREBASE_WEB_CLIENT_ID) {
    return {
      ok: false,
      code: 'android/missing-client-id',
      error: 'Client ID OAuth Web manquant dans la configuration Firebase.',
    };
  }

  const nativePayload = await new Promise<{
    ok: boolean;
    idToken?: string;
    email?: string;
    code?: number;
    sha1?: string;
    error?: string;
  }>((resolve) => {
    let settled = false;
    const win = window as unknown as {
      __zitouniOnNativeGoogleSignIn?: (payloadJson: string) => void;
    };
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      delete win.__zitouniOnNativeGoogleSignIn;
      resolve({
        ok: false,
        code: -2,
        sha1: getNativeAppSha1(),
        error: 'Délai dépassé lors de la sélection du compte Google Android.',
      });
    }, 90000);

    win.__zitouniOnNativeGoogleSignIn = (payloadJson: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      delete win.__zitouniOnNativeGoogleSignIn;
      try {
        resolve(JSON.parse(payloadJson));
      } catch {
        resolve({
          ok: false,
          code: -1,
          sha1: getNativeAppSha1(),
          error: 'Réponse Google native invalide.',
        });
      }
    };

    try {
      bridge.startGoogleSignIn?.(FIREBASE_WEB_CLIENT_ID);
    } catch (err) {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      delete win.__zitouniOnNativeGoogleSignIn;
      resolve({
        ok: false,
        code: -1,
        sha1: getNativeAppSha1(),
        error: err instanceof Error ? err.message : 'Impossible de lancer Google Sign-In natif.',
      });
    }
  });

  if (!nativePayload.ok || !nativePayload.idToken) {
    const statusCode = nativePayload.code;
    const sha1 = nativePayload.sha1 || getNativeAppSha1();
    if (statusCode === 12501) {
      return {
        ok: false,
        code: 'auth/popup-closed-by-user',
        error: 'Sélection du compte Google annulée.',
      };
    }
    if (statusCode === 10) {
      return {
        ok: false,
        code: 'android/developer-error',
        sha1,
        error: sha1
          ? `Empreinte SHA-1 de l’APK (${sha1}) non encore autorisée dans Firebase Console pour tn.zitouni.stockpda.`
          : 'Configuration OAuth Android incomplète (code 10). Ajoutez l’empreinte SHA-1 de cet APK dans Firebase Console.',
      };
    }
    if (statusCode === 7) {
      return {
        ok: false,
        code: 'auth/network-request-failed',
        error: 'Impossible de joindre Google Play Services. Vérifiez votre connexion Internet.',
      };
    }
    if (statusCode === 12500) {
      return {
        ok: false,
        code: 'android/sign-in-failed',
        sha1,
        error:
          'Échec Google Play Services (code 12500). Vérifiez qu’un compte Google est connecté sur le téléphone et que l’empreinte SHA-1 est ajoutée dans Firebase.',
      };
    }
    return {
      ok: false,
      code: statusCode !== undefined ? `android/${statusCode}` : 'android/error',
      sha1,
      error: nativePayload.error || 'Échec de la connexion Google native Android.',
    };
  }

  try {
    const credential = GoogleAuthProvider.credential(nativePayload.idToken);
    await signInWithCredential(auth, credential);
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      code: getFirebaseAuthErrorCode(err) || 'auth/credential-error',
      error: formatFirebaseAuthError(err),
    };
  }
}

export function getCurrentAuthHost(): string {
  if (typeof window !== 'undefined' && window.location.hostname) {
    return window.location.hostname;
  }
  return 'localhost';
}

export function isUnauthorizedDomainMessage(text?: string | null): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return (
    lower.includes('auth/unauthorized-domain') ||
    lower.includes('n’est pas encore autorisé') ||
    lower.includes("n'est pas encore autorisé")
  );
}

export function isEmailAuthNotEnabledMessage(text?: string | null): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return (
    lower.includes('auth/operation-not-allowed') ||
    lower.includes('sign-in method') ||
    lower.includes('e-mail/mot de passe')
  );
}

export function getFirebaseAuthErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }
  const msg = error instanceof Error ? error.message : String(error || '');
  const match = msg.match(/\(?(auth\/[a-z0-9-]+)\)?/i);
  return match ? match[1].toLowerCase() : '';
}

export function isPopupAuthError(error: unknown): boolean {
  const code = getFirebaseAuthErrorCode(error);
  return (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/popup-blocked' ||
    code === 'auth/cancelled-popup-request'
  );
}

export function formatFirebaseAuthError(error: unknown): string {
  const code = getFirebaseAuthErrorCode(error);
  const host = getCurrentAuthHost();
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;

  const raw = error instanceof Error ? error.message : String(error || 'Erreur de connexion Google.');
  const lower = raw.toLowerCase();

  if (lower.includes('disallowed_useragent')) {
    return 'Google bloque la connexion OAuth dans le navigateur intégré (WebView APK). Ouvrez l’application dans Google Chrome (lien Web / PWA) pour connecter Google Cloud.';
  }

  switch (code) {
    case 'auth/popup-closed-by-user':
      return inIframe
        ? 'La fenêtre Google a été fermée ou bloquée dans l’aperçu intégré. Autorisez les pop-ups ou ouvrez l’application dans un nouvel onglet navigateur.'
        : 'La fenêtre de connexion Google a été fermée avant la validation. Réessayez ou utilisez la connexion par redirection ci-dessous.';
    case 'auth/cancelled-popup-request':
      return 'Une fenêtre de connexion Google est déjà ouverte. Patientez quelques instants ou fermez l’autre fenêtre avant de réessayer.';
    case 'auth/popup-blocked':
      return 'Votre navigateur a bloqué la fenêtre Google (pop-up). Autorisez les fenêtres pop-up pour ce site ou utilisez la connexion par redirection ci-dessous.';
    case 'auth/unauthorized-domain':
      return `Le domaine « ${host} » n’est pas encore autorisé dans Firebase Authentication (projet ${FIREBASE_PROJECT_ID}).`;
    case 'auth/network-request-failed':
      return 'Impossible de joindre les serveurs Google. Vérifiez votre connexion Internet puis réessayez.';
    case 'auth/operation-not-allowed':
      return 'La connexion E-mail/Mot de passe (ou Google) n’est pas encore activée dans Firebase Console → Authentication → Sign-in method.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Adresse e-mail ou mot de passe Cloud incorrect (ou compte pas encore créé).';
    case 'auth/email-already-in-use':
      return 'Un compte Cloud existe déjà avec cette adresse e-mail. Cliquez sur « Se connecter » ou « Mot de passe oublié ».';
    case 'auth/weak-password':
      return 'Le mot de passe Cloud doit contenir au moins 6 caractères.';
    case 'auth/invalid-email':
      return 'Adresse e-mail invalide. Vérifiez le format (ex. nom@domaine.com).';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Patientez quelques instants avant de réessayer.';
    case 'auth/internal-error':
      return 'Erreur interne d’authentification Google. Ouvrez l’application dans un nouvel onglet Chrome puis réessayez.';
    default:
      return raw;
  }
}

export function formatCloudConnectionError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || 'Erreur de connexion Cloud.');
  let innerMsg = raw;
  let path = '';
  let email = auth.currentUser?.email || '';

  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as {
        error?: string;
        path?: string | null;
        authInfo?: { email?: string | null };
      };
      if (parsed.error) innerMsg = parsed.error;
      if (parsed.path) path = parsed.path;
      if (parsed.authInfo?.email) email = parsed.authInfo.email;
    } catch {
      // Keep raw string
    }
  }

  const lower = innerMsg.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail && cleanEmail !== 'studioennawress@gmail.com') {
      return `Accès Cloud refusé pour « ${cleanEmail} ». Connectez d’abord le compte Super Admin (studioennawress@gmail.com) au Cloud, puis autorisez « ${cleanEmail} » dans l’onglet Comptes Google.`;
    }
    return `Permission Firestore refusée (${path || 'espace Cloud'}). Vérifiez que votre compte Google (${cleanEmail || 'non connecté'}) est bien vérifié et autorisé.`;
  }
  if (lower.includes('not-found') || lower.includes('does not exist')) {
    return `La base Cloud Firestore « ${FIREBASE_DATABASE_ID} » n’existe pas encore dans le projet « ${FIREBASE_PROJECT_ID} ». Créez Cloud Firestore (base (default)) dans la console Firebase.`;
  }
  if (lower.includes('unavailable') || lower.includes('the client is offline') || lower.includes('failed to get document')) {
    return `Impossible de joindre Cloud Firestore (projet ${FIREBASE_PROJECT_ID}, base ${FIREBASE_DATABASE_ID}). Vérifiez dans la console Firebase que Cloud Firestore est bien créé (et pas uniquement Realtime Database) ainsi que votre connexion Internet. Détail : ${innerMsg}`;
  }
  if (lower.includes('quota exceeded')) {
    return 'Quota journalier Firestore dépassé. Réessayez demain (minuit heure du Pacifique) ou vérifiez le plan Firebase.';
  }
  return innerMsg;
}

