import { emptyTypeStats, weaknessProfile } from "@set/core";
import type { Env } from "./index";

const DAY_MS = 86_400_000;
// 52 weeks plus a day of slack: local dates can run a day ahead of UTC. The client clips.
const ACTIVITY_DAYS = 52 * 7 + 1;

const ordinal = (mu: number, sigma: number) => Math.round(mu - 3 * sigma);
// The caller's latest DELETE /stats, or 0: everything before it is left out of GET /stats.
const SINCE_RESET = "(SELECT COALESCE(MAX(reset_at), 0) FROM stats_resets WHERE uid = ?1)";

interface TypeRow {
  drill_attempts: number;
  drill_correct: number;
  drill_ms: number;
  opportunities: number;
  takes: number;
  total_ms: number;
  type_mask: number;
}

/**
 * GET /stats, backing reqs 31-34 in one D1 round trip. Trends cover validated results per
 * mode and local day, with multiplayer as mode `multiplayer` (sets per game in the score
 * columns); the client picks each mode's primary metric. Results stored and matches ended at or
 * before the caller's last reset are left out; both are server times, so a phone's clock can't
 * bring old games back.
 */
export async function getStats(uid: string, env: Env): Promise<Response> {
  const since = new Date(Date.now() - ACTIVITY_DAYS * DAY_MS).toISOString().slice(0, 10);
  const [trends, types, record, rating, history, activity] = await env.DB.batch([
    env.DB.prepare(
      `SELECT mode, local_date AS localDate, COUNT(*) AS games,
         MIN(duration_ms) AS minDurationMs, AVG(duration_ms) AS avgDurationMs,
         MAX(score) AS maxScore, AVG(score) AS avgScore,
         MIN(mean_ms) AS minMeanMs, AVG(mean_ms) AS avgMeanMs
       FROM results WHERE uid = ?1 AND validated = 1 AND received_at > ${SINCE_RESET}
       GROUP BY mode, local_date
       UNION ALL
       SELECT 'multiplayer', mp.local_date, COUNT(*), NULL, NULL, MAX(sets), AVG(sets), NULL, NULL
       FROM match_players mp JOIN matches m ON m.id = mp.match_id
       WHERE mp.uid = ?1 AND m.ended_at > ${SINCE_RESET} GROUP BY mp.local_date
       ORDER BY localDate, mode`,
    ).bind(uid),
    env.DB.prepare("SELECT * FROM type_stats WHERE uid = ?").bind(uid),
    env.DB.prepare(
      `SELECT COUNT(*) AS games, COALESCE(SUM(rank = 1), 0) AS wins, AVG(sets) AS setsPerGame
       FROM match_players mp JOIN matches m ON m.id = mp.match_id
       WHERE mp.uid = ?1 AND m.ended_at > ${SINCE_RESET}`,
    ).bind(uid),
    env.DB.prepare("SELECT mu, sigma FROM ratings WHERE uid = ?").bind(uid),
    env.DB.prepare(
      `SELECT m.ended_at AS at, mp.rating_after AS rating
       FROM match_players mp JOIN matches m ON m.id = mp.match_id
       WHERE mp.uid = ?1 AND mp.rating_after IS NOT NULL AND m.ended_at > ${SINCE_RESET}
       ORDER BY m.ended_at`,
    ).bind(uid),
    env.DB.prepare(
      `SELECT local_date AS localDate, COUNT(*) AS games FROM (
         SELECT local_date FROM results WHERE uid = ?1 AND received_at > ${SINCE_RESET}
         UNION ALL SELECT mp.local_date FROM match_players mp JOIN matches m ON m.id = mp.match_id
           WHERE mp.uid = ?1 AND m.ended_at > ${SINCE_RESET})
       WHERE local_date >= ?2 GROUP BY local_date ORDER BY local_date`,
    ).bind(uid, since),
  ]);
  const stats = emptyTypeStats();
  for (const r of types.results as TypeRow[]) {
    stats[r.type_mask] = {
      drillAttempts: r.drill_attempts,
      drillCorrect: r.drill_correct,
      drillMs: r.drill_ms,
      opportunities: r.opportunities,
      takes: r.takes,
      totalMs: r.total_ms,
    };
  }
  const r = rating.results[0] as { mu: number; sigma: number } | undefined;
  return Response.json({
    activity: activity.results,
    multiplayer: {
      ...(record.results[0] as { games: number; setsPerGame: number | null; wins: number }),
      rating: r ? ordinal(r.mu, r.sigma) : null,
      ratingHistory: (history.results as { at: number; rating: number }[]).map((h) => ({
        at: h.at,
        rating: Math.round(h.rating),
      })),
    },
    trends: trends.results,
    weakness: weaknessProfile(stats),
  });
}

/**
 * DELETE /stats: starts the caller's stats over. Their per-type counters and rating are deleted;
 * their results and match seats stay, since leaderboards, challenges, and other players' match
 * records read them, and GET /stats skips everything before the reset instead.
 */
export async function resetStats(uid: string, env: Env): Promise<Response> {
  const run = (sql: string) => env.DB.prepare(sql).bind(uid);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO stats_resets (uid, reset_at) VALUES (?1, ?2)
       ON CONFLICT (uid) DO UPDATE SET reset_at = excluded.reset_at`,
    ).bind(uid, Date.now()),
    run("DELETE FROM type_stats WHERE uid = ?1"),
    run("DELETE FROM ratings WHERE uid = ?1"),
  ]);
  return Response.json({ reset: true });
}
