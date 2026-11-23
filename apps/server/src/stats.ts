import { emptyTypeStats, weaknessProfile } from "@trios/core";
import type { Env } from "./index";

const DAY_MS = 86_400_000;
// 52 weeks plus a day of slack: local dates can run a day ahead of UTC. The client clips.
const ACTIVITY_DAYS = 52 * 7 + 1;

const ordinal = (mu: number, sigma: number) => Math.round(mu - 3 * sigma);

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
 * columns); the client picks each mode's primary metric.
 */
export async function getStats(uid: string, env: Env): Promise<Response> {
  const since = new Date(Date.now() - ACTIVITY_DAYS * DAY_MS).toISOString().slice(0, 10);
  const [trends, types, record, rating, history, activity] = await env.DB.batch([
    env.DB.prepare(
      `SELECT mode, local_date AS localDate, COUNT(*) AS games,
         MIN(duration_ms) AS minDurationMs, AVG(duration_ms) AS avgDurationMs,
         MAX(score) AS maxScore, AVG(score) AS avgScore,
         MIN(mean_ms) AS minMeanMs, AVG(mean_ms) AS avgMeanMs
       FROM results WHERE uid = ?1 AND validated = 1 GROUP BY mode, local_date
       UNION ALL
       SELECT 'multiplayer', local_date, COUNT(*), NULL, NULL, MAX(sets), AVG(sets), NULL, NULL
       FROM match_players WHERE uid = ?1 GROUP BY local_date
       ORDER BY localDate, mode`,
    ).bind(uid),
    env.DB.prepare("SELECT * FROM type_stats WHERE uid = ?").bind(uid),
    env.DB.prepare(
      `SELECT COUNT(*) AS games, COALESCE(SUM(rank = 1), 0) AS wins, AVG(sets) AS setsPerGame
       FROM match_players WHERE uid = ?`,
    ).bind(uid),
    env.DB.prepare("SELECT mu, sigma FROM ratings WHERE uid = ?").bind(uid),
    env.DB.prepare(
      `SELECT m.ended_at AS at, mp.rating_after AS rating
       FROM match_players mp JOIN matches m ON m.id = mp.match_id
       WHERE mp.uid = ? AND mp.rating_after IS NOT NULL ORDER BY m.ended_at`,
    ).bind(uid),
    env.DB.prepare(
      `SELECT local_date AS localDate, COUNT(*) AS games FROM (
         SELECT local_date FROM results WHERE uid = ?1
         UNION ALL SELECT local_date FROM match_players WHERE uid = ?1)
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
