import { compareResults, type Mode } from "@trios/core";
import type { Env } from "./index";

const TOP = 50;

/** Restricts `e.uid` to the caller (?2) and their accepted friends. */
const FRIENDS_ONLY = `AND (e.uid = ?2 OR e.uid IN (
  SELECT user_b FROM friendships WHERE user_a = ?2 AND status = 'accepted'
  UNION SELECT user_a FROM friendships WHERE user_b = ?2 AND status = 'accepted'))`;

interface EntryRow {
  duration_ms: number;
  mean_ms: number | null;
  misses: number;
  received_at: number;
  score: number;
  uid: string;
  username: string | null;
}

/**
 * Top 50 plus the caller's own rank, ordered by `compareResults` so leaderboards and
 * personal bests share one ordering (reqs 14, 15).
 */
// ponytail: loads and sorts every entry in JS; fine at friends-group scale, move to SQL ORDER BY if boards grow.
function ranked(mode: Mode, rows: EntryRow[], uid: string) {
  const entries = rows
    .map((r) => ({
      durationMs: r.duration_ms,
      meanMs: r.mean_ms,
      misses: r.misses,
      receivedAt: r.received_at,
      score: r.score,
      uid: r.uid,
      username: r.username,
    }))
    .sort((a, b) => compareResults(mode, a, b))
    .map((e, i) => ({ rank: i + 1, ...e }));
  return { entries: entries.slice(0, TOP), me: entries.find((e) => e.uid === uid) ?? null };
}

/** GET /daily/<date>/leaderboard: validated first attempts only (req 14). */
export async function dailyLeaderboard(
  uid: string,
  date: string,
  friends: boolean,
  env: Env,
): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT e.uid, u.username, e.duration_ms, e.duration_ms AS score, NULL AS mean_ms, e.misses,
       e.received_at
     FROM daily_entries e LEFT JOIN users u ON u.uid = e.uid
     WHERE e.utc_date = ?1 ${friends ? FRIENDS_ONLY : ""}`,
  )
    .bind(...(friends ? [date, uid] : [date]))
    .all<EntryRow>();
  return Response.json(ranked("daily", results, uid));
}

/** GET /challenges/<id>/leaderboard (req 15). */
export async function challengeLeaderboard(
  uid: string,
  id: string,
  friends: boolean,
  env: Env,
): Promise<Response> {
  const challenge = await env.DB.prepare("SELECT mode FROM challenges WHERE id = ?")
    .bind(id)
    .first<{ mode: Mode }>();
  if (!challenge) return Response.json({ error: "not_found" }, { status: 404 });
  const { results } = await env.DB.prepare(
    `SELECT e.uid, u.username, r.duration_ms, r.score, r.mean_ms, r.misses, r.received_at
     FROM challenge_entries e
     JOIN results r ON r.id = e.result_id
     LEFT JOIN users u ON u.uid = e.uid
     WHERE e.challenge_id = ?1 ${friends ? FRIENDS_ONLY : ""}`,
  )
    .bind(...(friends ? [id, uid] : [id]))
    .all<EntryRow>();
  return Response.json(ranked(challenge.mode, results, uid));
}
