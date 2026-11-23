import { useSyncExternalStore } from "react";
import { api } from "./api";
import { watchUser } from "./auth";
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

/** Tracks the signed-in account for the app's lifetime. */
export function startAccount(): () => void {
  return watchUser((uid) => {
    if (uid === (current?.uid ?? null)) return;
    set(uid ? { uid, username: undefined } : null);
    if (!uid) return;
    void onSignedIn(uid);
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
