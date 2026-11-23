import { router } from "expo-router";
import { getAccount } from "./account";
import { track } from "./analytics";
import { api } from "./api";
import { syncResults } from "./sync";

/** POST /challenges reply (req 15). */
export type Challenge = { id: string; mode: string; seed: string; url: string };

/**
 * Creating or sending needs an account (req 15): a guest gets the sign-in screen and false.
 */
export function requireSignIn(): boolean {
  if (getAccount()) return true;
  router.push("/sign-in");
  return false;
}

/** "Challenge a friend" from a start screen: a fresh seed for `mode`, with an optional practice mask. */
export async function createFreshChallenge(mode: string, targetMask?: number): Promise<Challenge> {
  const c = await api<Challenge>("/challenges", { body: { mode, targetMask }, method: "POST" });
  track("challenge_created", { mode });
  return c;
}

/**
 * "Share as challenge" on a finished result. The server reuses the result's seed, so the
 * result must be uploaded first; a sync that has not landed yet surfaces as an error.
 */
export async function createChallengeFromResult(resultId: string): Promise<Challenge> {
  await syncResults();
  const c = await api<Challenge>("/challenges", { body: { resultId }, method: "POST" });
  track("challenge_created", { mode: c.mode });
  return c;
}

/** Opens the friend picker plus share sheet for a created challenge. */
export const openSend = (id: string) => router.push(`/c/${id}/send`);
