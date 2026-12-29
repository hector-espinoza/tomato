import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

interface FirebaseAppletConfig {
  apiKey: string;
  appId: string;
  authDomain: string;
  messagingSenderId?: string;
  projectId: string;
  storageBucket?: string;
  firestoreDatabaseId?: string;
}

// Loads gitignored firebase-applet-config.json when present locally, or falls back to VITE_FIREBASE_* env vars
const localConfigModules = import.meta.glob<{ default: FirebaseAppletConfig }>(
  '../firebase-applet-config.json',
  { eager: true }
);
const localConfig = Object.values(localConfigModules)[0]?.default;

const rawFirebaseConfig: FirebaseAppletConfig = localConfig ?? {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID || 'tomato-db',
};

const firebaseConfig: FirebaseAppletConfig = {
  ...rawFirebaseConfig,
  authDomain:
    typeof window !== 'undefined' && window.location.hostname.endsWith('.cloud.run')
      ? window.location.hostname
      : rawFirebaseConfig.authDomain,
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || 'tomato-db');
export const auth = getAuth(app);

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
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export function isEmbeddedPreview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
}

export interface SignInResult {
  user: User | null;
  redirecting?: boolean;
  needsStandaloneBrowser?: boolean;
  errorMessage?: string;
}

const POPUP_REDIRECT_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/cancelled-popup-request',
]);

export async function completeRedirectSignIn(): Promise<SignInResult> {
  if (typeof getRedirectResult !== 'function') {
    return { user: null };
  }
  try {
    const result = await getRedirectResult(auth);
    return { user: result?.user ?? null };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code)
        : '';
    if (code === 'auth/unauthorized-domain') {
      return {
        user: null,
        needsStandaloneBrowser: true,
        errorMessage:
          'This domain is still authorizing. Wait a few seconds and reload, or open the app in a standalone tab.',
      };
    }
    return {
      user: null,
      errorMessage: 'Could not complete Google Sign-In. Please try again.',
    };
  }
}

export async function signInWithGoogle(): Promise<SignInResult> {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return { user: null };
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const embedded = isEmbeddedPreview();

  // On standalone mobile browsers (Android Chrome, iOS Safari), redirect sign-in avoids lost window.opener / blocked popup failures
  if (!embedded && isMobileBrowser() && typeof signInWithRedirect === 'function') {
    try {
      await signInWithRedirect(auth, provider);
      return { user: null, redirecting: true };
    } catch {
      return {
        user: null,
        errorMessage: 'Could not start Google Sign-In. Please try again.',
      };
    }
  }

  try {
    const credential = await signInWithPopup(auth, provider);
    return { user: credential.user };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code)
        : '';

    if (
      !embedded &&
      POPUP_REDIRECT_FALLBACK_CODES.has(code) &&
      typeof signInWithRedirect === 'function'
    ) {
      try {
        await signInWithRedirect(auth, provider);
        return { user: null, redirecting: true };
      } catch {
        // Fall through to error message below
      }
    }

    if (code === 'auth/popup-closed-by-user' && !embedded) {
      return {
        user: null,
        errorMessage: 'Sign-in window was closed before completing. Tap Sign in with Google to try again.',
      };
    }

    if (code === 'auth/unauthorized-domain' || embedded || POPUP_REDIRECT_FALLBACK_CODES.has(code)) {
      return {
        user: null,
        needsStandaloneBrowser: true,
        errorMessage:
          code === 'auth/unauthorized-domain'
            ? 'This domain is still authorizing. Wait a few seconds and reload, or open the app in a standalone tab.'
            : 'The browser blocked the sign-in popup. Open Tomato in a standalone tab to sign in with Google.',
      };
    }
    return {
      user: null,
      errorMessage: 'Could not sign in with Google. Please try again.',
    };
  }
}

export async function signOutUser(): Promise<void> {
  await fbSignOut(auth);
}
