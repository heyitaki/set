import { useSyncExternalStore } from "react";
import { identify } from "./analytics";
import { api } from "./api";
import { deleteFirebaseUser, signOut, watchUser } from "./auth";
import { registerPush, unregisterPush } from "./notifications";
import { closeRooms } from "./room";
import { onSignedIn } from "./sync";

/** `username` is undefined until GET /me answers, and null until the first pick (req 26). */
export type Account = { uid: string; username: string | null | undefined };

export type Me = { uid: string; username: string | null; usernameChangedAt: number | null };

let current: Account | null = null;
const listeners = new Set<() => void>();

function set(next: Account | null) {
  current = next;
  listeners.forEach((l) => l());
}

export function getAccount(): Account | null {
  return current;
}

export function setUsername(uid: string, username: string): void {
  if (current?.uid === uid) set({ uid, username });
}

async function loadMe(uid: string) {
  try {
    const me = await api<Me>("/me", { uid });
    if (current?.uid === uid) set({ uid, username: me.username });
  } catch {
    // Offline: the username stays unknown until the next sign-in or app open.
  }
}

/**
 * Req 30: leaves any room, has the server delete the account's rows, then deletes the
 * Firebase user. `password` answers an email account's re-authentication prompt. If the
 * user cancels that, the data is already gone, so the device just signs out.
 */
export async function deleteAccount(password: () => Promise<string | null>): Promise<void> {
  closeRooms();
  await api("/me", { method: "DELETE" });
  if (!(await deleteFirebaseUser(password).catch(() => false))) await signOut();
}

/** Signs out after dropping this device's push token for the account. */
export async function signOutAccount(): Promise<void> {
  await unregisterPush();
  await signOut();
}

/** Tracks the signed-in account for the app's lifetime. */
export function startAccount(): () => void {
  return watchUser((uid) => {
    if (uid === (current?.uid ?? null)) return;
    set(uid ? { uid, username: undefined } : null);
    identify(uid);
    if (!uid) return;
    void onSignedIn(uid);
    void registerPush(uid);
    void loadMe(uid);
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAccount(): Account | null {
  return useSyncExternalStore(subscribe, getAccount);
}
