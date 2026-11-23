import { api } from "./api";
import { currentUid } from "./auth";
import { markSynced, type QueuedResult, queuedResults, startGuestImport } from "./db";

// The server's batch limit for POST /results.
const BATCH = 100;

let chain: Promise<void> = Promise.resolve();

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

async function flush(): Promise<void> {
  const uid = currentUid();
  if (!uid) return;
  const queued = queuedResults(uid);
  for (let i = 0; i < queued.length; i += BATCH) {
    let acked: string[];
    try {
      ({ acked } = await api<{ acked: string[] }>("/results", {
        body: { results: queued.slice(i, i + BATCH).map(toSubmission) },
        method: "POST",
        uid,
      }));
    } catch {
      // Offline, a server error, or another account signed in: the rows stay queued for the next trigger.
      return;
    }
    markSynced(uid, acked);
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
