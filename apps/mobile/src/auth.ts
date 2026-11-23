import {
  type Auth,
  type AuthCredential,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  FacebookAuthProvider,
  getAuth,
  getIdToken,
  GoogleAuthProvider,
  linkWithCredential,
  OAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from "@react-native-firebase/auth";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import { randomCode } from "@trios/core";
import * as AppleAuthentication from "expo-apple-authentication";
import { sha256 } from "js-sha256";
import {
  AuthenticationToken,
  LoginManager,
  Settings as FacebookSettings,
} from "react-native-fbsdk-next";
import { AUTH_EMULATOR_HOST, AUTH_EMULATOR_PORT, USE_AUTH_EMULATOR } from "./config";

/** "conflict": the email belongs to another provider; sign in with that one to link (req 25). */
export type SignInOutcome = "cancelled" | "conflict" | "ok";

let instance: Auth | null = null;
let googleConfigured = false;
let facebookInitialized = false;
// The credential refused with account-exists-with-different-credential, linked after the next sign-in.
let pending: AuthCredential | null = null;

function auth(): Auth {
  if (!instance) {
    instance = getAuth();
    if (USE_AUTH_EMULATOR) {
      connectAuthEmulator(instance, `http://${AUTH_EMULATOR_HOST}:${AUTH_EMULATOR_PORT}`);
    }
  }
  return instance;
}

export const errorCode = (e: unknown): string | undefined =>
  (e as { code?: unknown } | null)?.code as string | undefined;

export function clearPendingLink(): void {
  pending = null;
}

export function currentUid(): string | null {
  return auth().currentUser?.uid ?? null;
}

/**
 * A fresh ID token for the signed-in user. With `uid`, refuses when someone else
 * is signed in, so an upload recorded for one account never goes out as another.
 */
export async function idToken(uid?: string): Promise<string> {
  const user = auth().currentUser;
  if (!user || (uid !== undefined && user.uid !== uid)) throw new Error("not signed in");
  return getIdToken(user);
}

/** Calls `listener` with the uid on every sign-in and sign-out, and once at startup. */
export function watchUser(listener: (uid: string | null) => void): () => void {
  return onAuthStateChanged(auth(), (user) => listener(user?.uid ?? null));
}

export function signOut(): Promise<void> {
  pending = null;
  return firebaseSignOut(auth());
}

export function resetPassword(email: string): Promise<void> {
  return sendPasswordResetEmail(auth(), email.trim());
}

/** The sign-in already succeeded, so a failed link is logged and never fails it. */
async function linkPending(user: User): Promise<void> {
  const c = pending;
  pending = null;
  if (c) await linkWithCredential(user, c).catch((e: unknown) => console.warn("link failed", e));
}

async function withCredential(credential: AuthCredential): Promise<SignInOutcome> {
  try {
    const { user } = await signInWithCredential(auth(), credential);
    await linkPending(user);
    return "ok";
  } catch (e) {
    if (errorCode(e) !== "auth/account-exists-with-different-credential") throw e;
    pending = credential;
    return "conflict";
  }
}

export async function signInWithEmail(email: string, password: string): Promise<SignInOutcome> {
  const { user } = await signInWithEmailAndPassword(auth(), email.trim(), password);
  await linkPending(user);
  return "ok";
}

export async function signUpWithEmail(email: string, password: string): Promise<SignInOutcome> {
  const { user } = await createUserWithEmailAndPassword(auth(), email.trim(), password);
  await linkPending(user);
  return "ok";
}

// Each provider flow yields a Firebase credential, or null when the user cancels.
// Apple and Facebook get the SHA-256 of a nonce; Firebase checks it against the raw one.
async function appleCredential(): Promise<AuthCredential | null> {
  const rawNonce = randomCode(32);
  let r: AppleAuthentication.AppleAuthenticationCredential;
  try {
    r = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: sha256(rawNonce),
    });
  } catch (e) {
    if (errorCode(e) === "ERR_REQUEST_CANCELED") return null;
    throw e;
  }
  if (!r.identityToken) throw new Error("Apple returned no identity token");
  return new OAuthProvider("apple.com").credential({ idToken: r.identityToken, rawNonce });
}

async function googleCredential(): Promise<AuthCredential | null> {
  if (!googleConfigured) {
    // The iOS client id comes from GoogleService-Info.plist.
    GoogleSignin.configure();
    googleConfigured = true;
  }
  const r = await GoogleSignin.signIn();
  if (r.type === "cancelled") return null;
  if (!r.data.idToken) throw new Error("Google returned no ID token");
  return GoogleAuthProvider.credential(r.data.idToken);
}

// ponytail: Limited Login is iOS-only; Android (a non-goal) would need the access-token path.
async function facebookCredential(): Promise<AuthCredential | null> {
  if (!facebookInitialized) {
    FacebookSettings.initializeSDK();
    facebookInitialized = true;
  }
  const rawNonce = randomCode(32);
  const r = await LoginManager.logInWithPermissions(
    ["public_profile", "email"],
    "limited",
    sha256(rawNonce),
  );
  if (r.isCancelled) return null;
  const token = await AuthenticationToken.getAuthenticationTokenIOS();
  if (!token) throw new Error("Facebook returned no authentication token");
  return FacebookAuthProvider.credential(token.authenticationToken, rawNonce);
}

const PROVIDER_CREDENTIALS: Record<string, () => Promise<AuthCredential | null>> = {
  "apple.com": appleCredential,
  "facebook.com": facebookCredential,
  "google.com": googleCredential,
};

async function signInWith(get: () => Promise<AuthCredential | null>): Promise<SignInOutcome> {
  const credential = await get();
  return credential ? withCredential(credential) : "cancelled";
}

export const signInWithApple = () => signInWith(appleCredential);
export const signInWithFacebook = () => signInWith(facebookCredential);
export const signInWithGoogle = () => signInWith(googleCredential);

/**
 * Deletes the signed-in Firebase user (req 30's last step). When Firebase wants a recent
 * login, re-runs the user's provider flow (or asks `password` for an email account) and
 * retries. Returns false when the user cancels the re-authentication.
 */
export async function deleteFirebaseUser(password: () => Promise<string | null>): Promise<boolean> {
  const user = auth().currentUser;
  if (!user) return true;
  try {
    await deleteUser(user);
    return true;
  } catch (e) {
    if (errorCode(e) !== "auth/requires-recent-login") throw e;
  }
  const provider = user.providerData[0]?.providerId;
  let credential: AuthCredential | null;
  if (provider === "password") {
    const p = await password();
    credential = p === null ? null : EmailAuthProvider.credential(user.email ?? "", p);
  } else {
    const get = provider ? PROVIDER_CREDENTIALS[provider] : undefined;
    if (!get) throw new Error(`cannot re-authenticate provider ${provider}`);
    credential = await get();
  }
  if (!credential) return false;
  await reauthenticateWithCredential(user, credential);
  await deleteUser(user);
  return true;
}
