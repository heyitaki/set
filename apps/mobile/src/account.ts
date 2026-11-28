import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { identify } from "./analytics";
import { api } from "./api";
import { deleteFirebaseUser, signOut, watchUser } from "./auth";
import { registerPush, unregisterPush } from "./notifications";
import { closeRooms } from "./room";
import { changed, clearGames, dropQueued, lastGames } from "./db";
import { onSignedIn, syncResults } from "./sync";

/** `username` is undefined until GET /me answers, and null until the first pick (req 26). */
export type Account = { uid: string; username: string | null | undefined };

export type Me = { uid: string; username: string | null; usernameChangedAt: number | null };

/** undefined until Firebase reports the restored session, so screens don't redirect early. */
let current: Account | null | undefined = undefined;
const listeners = new Set<() => void>();

function set(next: Account | null) {
  current = next;
  listeners.forEach((l) => l());
}

export function getAccount(): Account | null | undefined {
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
 * Firebase user. `password` answers an email account's re-authentication prompt. Resolves
 * false when the Firebase user survives (re-authentication cancelled or failed): the data is
 * already gone, so the device signs out. Rejects only when the server deletion fails.
 */
export async function deleteAccount(password: () => Promise<string | null>): Promise<boolean> {
  const uid = current?.uid;
  closeRooms();
  // An upload still running could re-create results after the delete lands.
  await syncResults().catch(() => {});
  await api("/me", { method: "DELETE", uid });
  // Queued rows would otherwise upload again if this Firebase user signs back in.
  if (uid) dropQueued(uid);
  const deleted = await deleteFirebaseUser(password).catch((e: unknown) => {
    console.warn("Firebase user deletion failed", e);
    return false;
  });
  if (!deleted) await signOut();
  return deleted;
}

/** Why a stats reset did not start, worded for the player. */
export class ResetRefused extends Error {}

let resetting = false;

/**
 * Starts the stats of `uid`, the account the player confirmed for, over (null: signed out). An
 * account first uploads its queued games, then the server starts its stats over (DELETE /stats),
 * and last this device's games are deleted. A game that can't upload yet does so later, for its
 * leaderboard entry only: the server leaves games from before the reset out of the stats. Rejects with this device's games left in place; trying again is always safe.
 */
export async function resetStats(uid: string | null): Promise<void> {
  // Rowids start over once a table is empty, so a second reset's `last` would reach newer games.
  if (resetting) throw new ResetRefused("A reset is already running.");
  resetting = true;
  try {
    await reset(uid);
  } finally {
    resetting = false;
  }
}

async function reset(uid: string | null): Promise<void> {
  const last = lastGames();
  if (current === undefined || (current?.uid ?? null) !== uid)
    throw new ResetRefused("The signed-in account changed, so nothing was reset. Try again.");
  if (uid) {
    await syncResults();
    try {
      await api("/stats", { method: "DELETE", uid });
    } catch (e) {
      // The server may have reset them and only its reply was lost.
      changed();
      throw e;
    }
  }
  clearGames(last);
}

/** Signs out after dropping this device's push token for the account. */
export async function signOutAccount(): Promise<void> {
  await unregisterPush();
  await signOut();
}

/** Tracks the signed-in account for the app's lifetime. */
export function startAccount(): () => void {
  const stop = watchUser((uid) => {
    const prev = current;
    if (prev !== undefined && uid === (prev?.uid ?? null)) return;
    set(uid ? { uid, username: undefined } : null);
    if (!uid) {
      // Startup while signed out has nothing to reset.
      if (prev !== undefined) identify(null);
      return;
    }
    identify(uid);
    void onSignedIn(uid);
    void registerPush(uid);
    void loadMe(uid);
  });
  // Queued results retry on every return to the foreground, not only on cold start.
  const resumed = AppState.addEventListener("change", (s) => {
    if (s === "active") void syncResults();
  });
  return () => {
    stop();
    resumed.remove();
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAccount(): Account | null | undefined {
  return useSyncExternalStore(subscribe, getAccount);
}
