import { api, ApiError } from "./api";
import { currentUid } from "./auth";
import { markSynced, type QueuedResult, queuedResults, startGuestImport } from "./db";

// The server's batch limit for POST /results.
const BATCH = 100;

let chain: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

/** Calls `listener` whenever the server acknowledges uploaded results; returns the unsubscribe. */
export function onSynced(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const toSubmission = (r: QueuedResult) => ({
  challengeId: r.challengeId,
  events: r.events,
  guestUpload: r.guestUpload,
  id: r.id,
  localDate: r.localDate,
  mode: r.mode,
  seed: r.seed,
  startedAt: r.startedAt,
});

/**
 * The ids to take off the queue. The server answers 400 for a whole batch if any one row is
 * malformed, so a 400 retries row by row, and a row refused on its own is dropped: left
 * queued, it would sit in every later batch and block all uploads for the account.
 */
async function upload(uid: string, rows: QueuedResult[]): Promise<string[]> {
  try {
    const { acked } = await api<{ acked: string[] }>("/results", {
      body: { results: rows.map(toSubmission), sentAt: Date.now() },
      method: "POST",
      uid,
    });
    return acked;
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 400)) throw e;
    if (rows.length === 1) return [rows[0].id];
    const ids: string[] = [];
    for (const r of rows) ids.push(...(await upload(uid, [r])));
    return ids;
  }
}

async function flush(): Promise<void> {
  const uid = currentUid();
  if (!uid) return;
  const queued = queuedResults(uid);
  for (let i = 0; i < queued.length; i += BATCH) {
    let acked: string[];
    try {
      acked = await upload(uid, queued.slice(i, i + BATCH));
    } catch {
      // Offline, a server error, or another account signed in: the rows stay queued for the next trigger.
      return;
    }
    markSynced(uid, acked);
    if (acked.length) listeners.forEach((l) => l());
  }
}

/**
 * Uploads what the signed-in account may upload (req 27). Runs serially so two
 * triggers never send the same rows at once; call after each result, sign-in, and app open.
 */
export function syncResults(): Promise<void> {
  // A throw in one flush must not leave the chain rejected, or no later sync would run.
  return (chain = chain.then(flush, flush));
}

/** First sign-in on this device starts the guest import; every sign-in retries the queue. */
export function onSignedIn(uid: string): Promise<void> {
  startGuestImport(uid);
  return syncResults();
}
