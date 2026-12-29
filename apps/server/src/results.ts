import {
  compareResults,
  humanPace,
  MODES,
  type Mode,
  parseSeed,
  replay,
  type TypeStats,
} from "@set/core";
import { usernameOf } from "./friends";
import type { Env } from "./index";
import { sendPush } from "./push";
import { afterReset } from "./stats";

const MAX_BATCH = 100;
const MAX_EVENTS = 2000;
const DAY_MS = 86_400_000;
/**
 * How far apart two clocks set over the network may read (Firebase's, D1's, this Worker's, the
 * phone's), including the up to 1 s a sign-in time loses to whole seconds.
 */
const CLOCK_SLACK_MS = 5000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Req 14: from a day before the seed's UTC date to the end of the following day. */
function inDailyWindow(date: string, now: number): boolean {
  const dayStart = Date.parse(`${date}T00:00:00Z`);
  return now >= dayStart - DAY_MS && now < dayStart + 2 * DAY_MS;
}

/**
 * The first opened game holds the ranked attempt, even if it never finishes. A challenge start
 * names the board's seed and stores nothing for another board, so a crafted link that tags some
 * other game with the challenge cannot use up the player's attempt.
 */
export async function startRanked(
  uid: string,
  target: { date: string } | { challengeId: string },
  body: unknown,
  env: Env,
): Promise<Response> {
  const { resultId, seed } = (body ?? {}) as Record<string, unknown>;
  if (
    typeof resultId !== "string" ||
    !ID_RE.test(resultId) ||
    ("challengeId" in target && typeof seed !== "string")
  )
    return Response.json({ error: "start_invalid" }, { status: 400 });
  if ("date" in target) {
    const key = `daily:${target.date}`;
    if (parseSeed(key) && inDailyWindow(target.date, Date.now())) {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO ranked_starts (key, uid, result_id) VALUES (?1, ?2, ?3)",
      )
        .bind(key, uid, resultId)
        .run();
    }
  } else {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO ranked_starts (key, uid, result_id)
       SELECT 'challenge:' || id, ?2, ?3 FROM challenges WHERE id = ?1 AND seed = ?4`,
    )
      .bind(target.challengeId, uid, resultId, seed)
      .run();
  }
  return new Response(null, { status: 204 });
}

interface Submission {
  challengeId: string | null;
  events: unknown[];
  guestUpload: boolean;
  id: string;
  localDate: string;
  mode: Mode;
  seed: string;
  startedAt: number;
}

/** The submission's fields, or null when its shape, mode, or seed is malformed. */
function parseSubmission(x: unknown): Submission | null {
  if (typeof x !== "object" || x === null) return null;
  const { challengeId, events, guestUpload, id, localDate, mode, seed, startedAt } = x as Record<
    string,
    unknown
  >;
  if (typeof id !== "string" || !ID_RE.test(id)) return null;
  if (!MODES.includes(mode as Mode)) return null;
  if (typeof seed !== "string" || parseSeed(seed)?.mode !== mode) return null;
  if (!Array.isArray(events) || events.length > MAX_EVENTS) return null;
  if (typeof localDate !== "string" || !DATE_RE.test(localDate)) return null;
  if (!Number.isSafeInteger(startedAt) || (startedAt as number) < 0) return null;
  if (challengeId != null && (typeof challengeId !== "string" || challengeId.length !== 8))
    return null;
  if (guestUpload !== undefined && typeof guestUpload !== "boolean") return null;
  return {
    challengeId: (challengeId as string | undefined) ?? null,
    events,
    guestUpload: guestUpload ?? false,
    id,
    localDate,
    mode: mode as Mode,
    seed,
    startedAt: startedAt as number,
  };
}

/**
 * One D1 batch, a single transaction: the result row plus every derived write (Data model). With
 * `signedInAt`, an account deleted since that sign-in fails the batch with SIGN_IN_TOO_OLD.
 */
async function storeResult(
  uid: string,
  s: Submission,
  env: Env,
  signedInAt: number | null,
): Promise<void> {
  const now = Date.now();
  const out = replay(s.mode, s.seed, s.events);
  const r = out.ok ? out.result : null;
  // req 16: a rejected log is stored with validated = 0; its summary fields are zero.
  const stmts = [
    env.DB.prepare(
      `INSERT INTO results (id, uid, mode, seed, local_date, started_at, duration_ms, score, misses,
         mean_ms, events_json, validated, challenge_id, guest_upload, received_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)`,
    ).bind(
      s.id,
      uid,
      s.mode,
      s.seed,
      s.localDate,
      s.startedAt,
      r?.durationMs ?? 0,
      r?.score ?? 0,
      r?.misses ?? 0,
      r?.meanMs ?? null,
      JSON.stringify(s.events),
      r ? 1 : 0,
      s.challengeId,
      s.guestUpload ? 1 : 0,
      now,
    ),
  ];
  if (signedInAt !== null) {
    // After the insert above, so a game the results_deleted_account trigger refuses, or one already
    // stored, is still acknowledged. A row inserted with NULL deleted_at fails NOT NULL.
    stmts.push(
      env.DB.prepare(
        `INSERT INTO deleted_accounts (uid, deleted_at)
         SELECT uid, NULL FROM deleted_accounts WHERE uid = ?1 AND deleted_at > ?2`,
      ).bind(uid, signedInAt + CLOCK_SLACK_MS),
    );
  }
  // req 32 counts every stored result, validated or not; guest uploads feed stats too (req 27).
  const stats = out.ok ? out.result.typeStats : out.typeStats;
  // The same time GET /stats counts a result from (RESULT_COUNTS).
  stmts.push(...typeStatsWrites(uid, stats, Math.min(now, s.startedAt), s.localDate, env));
  // Leaderboards take only a validated, signed-in first attempt at a human pace. "First" counts every earlier
  // non-guest submission with the same seed or challenge, validated or not (reqs 14, 15, 27).
  // OR IGNORE: an entry conflict must never fail the batch, or the result could never be stored.
  if (r && !s.guestUpload && humanPace(s.mode, r)) {
    const date = parseSeed(s.seed)?.date;
    if (date && inDailyWindow(date, now)) {
      stmts.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO daily_entries (utc_date, uid, result_id, duration_ms, misses, received_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6
           WHERE NOT EXISTS (SELECT 1 FROM results
             WHERE uid = ?2 AND seed = ?7 AND guest_upload = 0 AND id != ?3)
           AND NOT EXISTS (SELECT 1 FROM ranked_starts WHERE key = ?7 AND uid = ?2 AND result_id != ?3)`,
        ).bind(date, uid, s.id, r.durationMs, r.misses, now, s.seed),
      );
    }
    if (s.challengeId) {
      stmts.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO challenge_entries (challenge_id, uid, result_id)
           SELECT id, ?2, ?3 FROM challenges WHERE id = ?1 AND seed = ?4
           AND NOT EXISTS (SELECT 1 FROM results
             WHERE uid = ?2 AND challenge_id = ?1 AND seed = ?4 AND guest_upload = 0 AND id != ?3)
           AND NOT EXISTS (SELECT 1 FROM ranked_starts
             WHERE key = 'challenge:' || ?1 AND uid = ?2 AND result_id != ?3)`,
        ).bind(s.challengeId, uid, s.id, s.seed),
      );
    }
  }
  await env.DB.batch(stmts);
  if (r && s.challengeId && !s.guestUpload) await notifyBeaten(uid, s.id, s.challengeId, env);
}

/**
 * req 15: pushes "challenge beaten" to the creator when the entry just written ranks above
 * the creator's own. A creator with no entry yet gets nothing.
 */
async function notifyBeaten(uid: string, resultId: string, challengeId: string, env: Env) {
  const cols = (t: string) =>
    `${t}.duration_ms AS ${t}_duration_ms, ${t}.score AS ${t}_score, ${t}.mean_ms AS ${t}_mean_ms,
     ${t}.misses AS ${t}_misses, ${t}.received_at AS ${t}_received_at`;
  try {
    // Joining on result_id = this result means a later attempt (history only) never notifies.
    const row = await env.DB.prepare(
      `SELECT c.creator_uid, c.mode, ${cols("m")}, ${cols("t")}
       FROM challenges c
       JOIN challenge_entries me ON me.challenge_id = c.id AND me.uid = ?2 AND me.result_id = ?3
       JOIN results m ON m.id = me.result_id
       JOIN challenge_entries ce ON ce.challenge_id = c.id AND ce.uid = c.creator_uid
       JOIN results t ON t.id = ce.result_id
       WHERE c.id = ?1 AND c.creator_uid != ?2`,
    )
      .bind(challengeId, uid, resultId)
      .first<Record<string, number | string | null>>();
    if (!row) return;
    const ranked = (t: string) => ({
      durationMs: row[`${t}_duration_ms`] as number,
      meanMs: row[`${t}_mean_ms`] as number | null,
      misses: row[`${t}_misses`] as number,
      receivedAt: row[`${t}_received_at`] as number,
      score: row[`${t}_score`] as number,
    });
    if (compareResults(row.mode as Mode, ranked("m"), ranked("t")) >= 0) return;
    await sendPush(env, [row.creator_uid as string], {
      title: "Challenge beaten",
      body: `${(await usernameOf(uid, env)) ?? "Someone"} beat your challenge`,
      data: { type: "challenge_beaten", challengeId },
    });
  } catch (e) {
    console.error("challenge beaten check failed", challengeId, e);
  }
}

const SIGN_IN_TOO_OLD = "NOT NULL constraint failed: deleted_accounts.deleted_at";

/**
 * Batch submit for sync (reqs 16, 27). Each result is its own atomic batch and is
 * acknowledged only once it commits. Two refusals roll the batch back and are acknowledged too,
 * since a retry would fail the same way: a primary-key conflict (already stored), and
 * `account_deleted` from the results_deleted_account trigger (a game from before its account's
 * deletion).
 *
 * A phone with a wrong clock can date a game from before the deletion after it. So when the clock
 * looks wrong and the player last signed in (`signedInAt`) before the deletion, a game that looks
 * newer is neither stored nor acknowledged: it may be a real new one, so the phone keeps it and it
 * stores once they sign in again. Known limits: a wrong start time that has already passed when the
 * game is sent looks right; a game that waited past its Daily's window gets no leaderboard entry,
 * and one that waited through a stats reset can count after it.
 */
export async function submitResults(
  uid: string,
  body: unknown,
  env: Env,
  signedInAt: number | null,
): Promise<Response> {
  const { results: list, sentAt } = (body ?? {}) as { results?: unknown; sentAt?: unknown };
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_BATCH) {
    return Response.json({ error: "results_invalid" }, { status: 400 });
  }
  const subs = list.map(parseSubmission);
  if (subs.some((s) => s === null)) {
    return Response.json({ error: "results_invalid" }, { status: 400 });
  }
  // Delivery delay only increases now minus sentAt, so correct only a phone clock ahead of the
  // server. A phone clock running behind stays uncorrected.
  // Known limit: an ahead clock is corrected up to the delivery delay late.
  const phoneNow = typeof sentAt === "number" && Number.isSafeInteger(sentAt) ? sentAt : null;
  const skew = phoneNow === null ? 0 : Math.min(Date.now() - phoneNow, 0);
  const acked: string[] = [];
  for (const s of subs as Submission[]) {
    // Delivery delay can hide a phone clock that is ahead, never make a correct one look ahead.
    const wrongClock = phoneNow === null || skew < -CLOCK_SLACK_MS || s.startedAt > phoneNow;
    s.startedAt += skew;
    try {
      await storeResult(uid, s, env, wrongClock ? signedInAt : null);
      acked.push(s.id);
    } catch (e) {
      const msg = String(e);
      if (msg.includes("UNIQUE constraint failed: results.id") || msg.includes("account_deleted"))
        acked.push(s.id);
      // Anything else stays unacknowledged, and the client retries it. A sign-in too old is
      // expected, so it is not logged.
      else if (!msg.includes(SIGN_IN_TOO_OLD)) console.error("result store failed", s.id, e);
    }
  }
  return Response.json({ acked });
}

// One list for the totals and their daily copy, so the two cannot come to count differently.
const ADD_COUNTS = `opportunities = opportunities + excluded.opportunities,
  takes = takes + excluded.takes,
  total_ms = total_ms + excluded.total_ms,
  drill_attempts = drill_attempts + excluded.drill_attempts,
  drill_correct = drill_correct + excluded.drill_correct,
  drill_ms = drill_ms + excluded.drill_ms`;

/**
 * Increments total and daily per-type counts (req 32) of one game played at `at`, skipping
 * empty types. Writes nothing for a game from before the player's last stats reset.
 */
export function typeStatsWrites(
  uid: string,
  stats: TypeStats,
  at: number,
  localDate: string,
  env: Env,
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  const daily: number[][] = [];
  for (let mask = 1; mask < 16; mask++) {
    const t = stats[mask];
    if (!t.opportunities && !t.takes && !t.drillAttempts) continue;
    daily.push([
      mask,
      t.opportunities,
      t.takes,
      t.totalMs,
      t.drillAttempts,
      t.drillCorrect,
      t.drillMs,
    ]);
    stmts.push(
      env.DB.prepare(
        `INSERT INTO type_stats (uid, type_mask, opportunities, takes, total_ms, drill_attempts,
           drill_correct, drill_ms)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE ${afterReset("?9")}
         ON CONFLICT (uid, type_mask) DO UPDATE SET ${ADD_COUNTS}`,
      ).bind(
        uid,
        mask,
        t.opportunities,
        t.takes,
        t.totalMs,
        t.drillAttempts,
        t.drillCorrect,
        t.drillMs,
        at,
      ),
    );
  }
  if (daily.length)
    stmts.push(
      env.DB.prepare(
        `INSERT INTO type_stats_daily (uid, local_date, type_mask, opportunities, takes, total_ms,
           drill_attempts, drill_correct, drill_ms, created_at)
         SELECT ?1, ?2, value ->> '$[0]', value ->> '$[1]', value ->> '$[2]', value ->> '$[3]',
           value ->> '$[4]', value ->> '$[5]', value ->> '$[6]', ?3
         FROM json_each(?4) WHERE ${afterReset("?5")}
         ON CONFLICT (uid, local_date, type_mask) DO UPDATE SET ${ADD_COUNTS}`,
      ).bind(uid, localDate, Date.now(), JSON.stringify(daily), at),
    );
  return stmts;
}
