import { emptyTypeStats, parseSeed, weaknessProfile } from "@set/core";
import type { Env } from "./index";

const DAY_MS = 86_400_000;
// 52 weeks plus a day of slack: local dates can run a day ahead of UTC. The client clips.
const ACTIVITY_DAYS = 52 * 7 + 1;

const ordinal = (mu: number, sigma: number) => Math.round(mu - 3 * sigma);

/** SQL: a game at `at` (epoch ms) came after the latest DELETE /stats of the uid bound as ?1. */
export const afterReset = (at: string) =>
  `${at} > (SELECT COALESCE(MAX(reset_at), -1) FROM stats_resets WHERE uid = ?1)`;

// A game counts from when it was started, so one played before a reset but uploaded later (from
// another device), or still running at the reset, stays out. A solo game's start is the phone's
// time, which the time received caps.
const RESULT_COUNTS = afterReset("MIN(received_at, started_at)");
const COUNTED_MATCHES = `match_players mp JOIN matches m ON m.id = mp.match_id
  WHERE mp.uid = ?1 AND ${afterReset("m.started_at")}`;

interface TypeRow {
  drill_attempts: number;
  drill_correct: number;
  drill_ms: number;
  opportunities: number;
  takes: number;
  total_ms: number;
  type_mask: number;
}

function typeStats(rows: TypeRow[]) {
  const stats = emptyTypeStats();
  for (const r of rows) {
    stats[r.type_mask] = {
      drillAttempts: r.drill_attempts,
      drillCorrect: r.drill_correct,
      drillMs: r.drill_ms,
      opportunities: r.opportunities,
      takes: r.takes,
      totalMs: r.total_ms,
    };
  }
  return stats;
}

/**
 * GET /stats, backing reqs 31-34 in one D1 round trip. Trends cover validated results per
 * mode and local day, with multiplayer as mode `multiplayer` (sets per game in the score
 * columns); the client picks each mode's primary metric. Games from before the caller's last
 * reset are left out.
 */
export async function getStats(uid: string, env: Env, since: string[]): Promise<Response> {
  // A daily seed's date must be on the calendar, so parseSeed is the date check.
  if (since.length > 4 || since.some((d) => !parseSeed(`daily:${d}`)))
    return Response.json({ error: "since_invalid" }, { status: 400 });
  const dates = [...new Set(since)];
  const activitySince = new Date(Date.now() - ACTIVITY_DAYS * DAY_MS).toISOString().slice(0, 10);
  const [trends, types, record, rating, history, activity, daily, coverage] = await env.DB.batch([
    env.DB.prepare(
      `SELECT mode, local_date AS localDate, COUNT(*) AS games,
         MIN(duration_ms) AS minDurationMs, AVG(duration_ms) AS avgDurationMs,
         MAX(score) AS maxScore, AVG(score) AS avgScore,
         MIN(mean_ms) AS minMeanMs, AVG(mean_ms) AS avgMeanMs, NULL AS wins
       FROM results WHERE uid = ?1 AND validated = 1 AND ${RESULT_COUNTS}
       GROUP BY mode, local_date
       UNION ALL
       SELECT 'multiplayer', mp.local_date, COUNT(*), NULL, NULL, MAX(sets), AVG(sets), NULL, NULL,
         SUM(rank = 1)
       FROM ${COUNTED_MATCHES} GROUP BY mp.local_date
       ORDER BY localDate, mode`,
    ).bind(uid),
    env.DB.prepare("SELECT * FROM type_stats WHERE uid = ?").bind(uid),
    env.DB.prepare(
      `SELECT COUNT(*) AS games, COALESCE(SUM(rank = 1), 0) AS wins, AVG(sets) AS setsPerGame
       FROM ${COUNTED_MATCHES}`,
    ).bind(uid),
    env.DB.prepare("SELECT mu, sigma FROM ratings WHERE uid = ?").bind(uid),
    env.DB.prepare(
      `SELECT m.ended_at AS at, mp.local_date AS localDate, mp.rating_after AS rating
       FROM ${COUNTED_MATCHES} AND mp.rating_after IS NOT NULL
       ORDER BY m.ended_at`,
    ).bind(uid),
    env.DB.prepare(
      `SELECT local_date AS localDate, COUNT(*) AS games FROM (
         SELECT local_date FROM results WHERE uid = ?1 AND ${RESULT_COUNTS}
         UNION ALL SELECT mp.local_date FROM ${COUNTED_MATCHES})
       WHERE local_date >= ?2 GROUP BY local_date ORDER BY local_date`,
    ).bind(uid, activitySince),
    // TOTAL, since SUM fails on an integer overflow and a game's times have no upper bound.
    env.DB.prepare(
      `SELECT d.value AS since, t.type_mask, SUM(t.opportunities) AS opportunities,
         SUM(t.takes) AS takes, TOTAL(t.total_ms) AS total_ms,
         SUM(t.drill_attempts) AS drill_attempts, SUM(t.drill_correct) AS drill_correct,
         TOTAL(t.drill_ms) AS drill_ms
       FROM json_each(?2) d JOIN type_stats_daily t ON t.local_date >= d.value
       WHERE t.uid = ?1 GROUP BY d.value, t.type_mask`,
    ).bind(uid, JSON.stringify(dates)),
    // Known limit: games stored by a rolled-back Worker after the first dated one are undated too,
    // and this date does not cover them.
    env.DB.prepare(
      `SELECT MIN(created_at) AS first,
         COALESCE(SUM(opportunities + takes + drill_attempts), 0) =
           (SELECT COALESCE(SUM(opportunities + takes + drill_attempts), 0)
            FROM type_stats WHERE uid = ?1) AS complete
       FROM type_stats_daily WHERE uid = ?1`,
    ).bind(uid),
  ]);
  const dated = coverage.results[0] as { complete: number; first: number | null };
  const dailyRows = daily.results as (TypeRow & { since: string })[];
  const r = rating.results[0] as { mu: number; sigma: number } | undefined;
  return Response.json({
    activity: activity.results,
    datedSince: dated.complete ? null : (dated.first ?? Date.now()),
    multiplayer: {
      ...(record.results[0] as { games: number; setsPerGame: number | null; wins: number }),
      rating: r ? ordinal(r.mu, r.sigma) : null,
      ratingHistory: (history.results as { at: number; localDate: string; rating: number }[]).map(
        (h) => ({
          at: h.at,
          localDate: h.localDate,
          rating: Math.round(h.rating),
        }),
      ),
    },
    trends: trends.results,
    weakness: weaknessProfile(typeStats(types.results as TypeRow[])),
    weaknessSince: Object.fromEntries(
      dates.map((d) => [d, weaknessProfile(typeStats(dailyRows.filter((r) => r.since === d)))]),
    ),
  });
}

/**
 * DELETE /stats: starts the caller's stats over. Their per-type counters and rating are deleted;
 * their results and match seats stay, since leaderboards, challenges, and other players' match
 * records read them, and GET /stats skips everything before the reset instead. Writes still in
 * flight for an earlier game check `afterReset`, so they can't bring the counters back.
 */
export async function resetStats(uid: string, env: Env): Promise<Response> {
  const run = (sql: string) => env.DB.prepare(sql).bind(uid);
  await env.DB.batch([
    // Workers' clocks differ and requests can commit out of order, so the cutoff covers every
    // game already stored and never moves back. Every account gets one, even with no rows yet,
    // except a deleted account with no rows since its deletion: that is a reset sent before
    // DELETE /me that arrived after it.
    env.DB.prepare(
      `INSERT INTO stats_resets (uid, reset_at)
       SELECT ?1, MAX(?2,
         COALESCE((SELECT MAX(received_at) FROM results WHERE uid = ?1), 0),
         COALESCE((SELECT MAX(m.started_at) FROM match_players mp JOIN matches m ON m.id = mp.match_id
           WHERE mp.uid = ?1), 0))
       WHERE NOT EXISTS (SELECT 1 FROM deleted_accounts WHERE uid = ?1)
         OR EXISTS (SELECT 1 FROM users WHERE uid = ?1)
         OR EXISTS (SELECT 1 FROM results WHERE uid = ?1)
         OR EXISTS (SELECT 1 FROM match_players WHERE uid = ?1)
       ON CONFLICT (uid) DO UPDATE SET reset_at = MAX(reset_at, excluded.reset_at)`,
    ).bind(uid, Date.now()),
    run("DELETE FROM type_stats WHERE uid = ?1"),
    run("DELETE FROM ratings WHERE uid = ?1"),
  ]);
  return Response.json({ reset: true });
}
