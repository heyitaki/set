// In-memory stand-in for the native Firebase Auth module. Tests drive it through
// `mockAuthState` and override individual functions with jest's mock API.
type User = { uid: string };
type Listener = (user: User | null) => void;

export const mockAuthState = {
  auth: { currentUser: null as User | null },
  listeners: new Set<Listener>(),
  /** Signs `uid` in (or out with null) and notifies auth state listeners. */
  setUser(uid: string | null) {
    this.auth.currentUser = uid ? { uid } : null;
    this.listeners.forEach((l) => l(this.auth.currentUser));
  },
};

const credential = (providerId: string) => (token: string, secret?: string) => ({
  providerId,
  secret,
  token,
});

export const getAuth = jest.fn(() => mockAuthState.auth);
export const connectAuthEmulator = jest.fn();
export const getIdToken = jest.fn(async (user: User) => `token-${user.uid}`);
export const onAuthStateChanged = jest.fn((_auth: unknown, listener: Listener) => {
  mockAuthState.listeners.add(listener);
  listener(mockAuthState.auth.currentUser);
  return () => mockAuthState.listeners.delete(listener);
});
const signedIn = (uid: string) => {
  mockAuthState.setUser(uid);
  return { user: mockAuthState.auth.currentUser! };
};
export const signInWithCredential = jest.fn(async (_auth: unknown, c: { providerId: string }) =>
  signedIn(`${c.providerId}-user`),
);
export const signInWithEmailAndPassword = jest.fn(async () => signedIn("email-user"));
export const createUserWithEmailAndPassword = jest.fn(async () => signedIn("email-user"));
export const linkWithCredential = jest.fn(async (user: User) => ({ user }));
export const sendPasswordResetEmail = jest.fn(async () => {});
export const signOut = jest.fn(async () => mockAuthState.setUser(null));
export const deleteUser = jest.fn(async () => mockAuthState.setUser(null));
export const reauthenticateWithCredential = jest.fn(async () => ({}));

export const EmailAuthProvider = { credential: jest.fn(credential("password")) };

export const FacebookAuthProvider = { credential: jest.fn(credential("facebook.com")) };
export const GoogleAuthProvider = { credential: jest.fn(credential("google.com")) };
export class OAuthProvider {
  constructor(readonly providerId: string) {}
  credential({ idToken, rawNonce }: { idToken: string; rawNonce?: string }) {
    return credential(this.providerId)(idToken, rawNonce);
  }
}
