import { ordinal, rate, rating, type Rating } from "openskill";
import type { Env } from "../index";
import { typeStatsWrites } from "../results";
import type { GameEnd } from "./reducer";

export type Ratings = Record<string, { after: number; before: number }>;

/**
 * The game-end write (reqs 22, 23, 30): `matches`, `match_players`, `ratings`, and
 * `type_stats` in one D1 batch. A uid with no `users` row is a deleted account: its seat is
 * stored with uid NULL, its timeline takes with `by` null, and it gets no user-keyed write,
 * though it still sits in the `rate` call so the others' ranks are unchanged. An early end is stored unrated. Returns the rounded
 * ordinals for `game_over`, or null for an early end.
 */
export async function recordGame(code: string, end: GameEnd, env: Env): Promise<Ratings | null> {
  const { breakdown } = end;
  const players = breakdown.players;
  const uids = players.map((p) => p.uid);
  const marks = uids.map(() => "?").join(",");
  const [users, stored] = await env.DB.batch<{ mu?: number; sigma?: number; uid: string }>([
    env.DB.prepare(`SELECT uid FROM users WHERE uid IN (${marks})`).bind(...uids),
    env.DB.prepare(`SELECT uid, mu, sigma FROM ratings WHERE uid IN (${marks})`).bind(...uids),
  ]);
  const live = new Set(users.results.map((r) => r.uid));
  const before = new Map<string, Rating>(
    stored.results.map((r) => [r.uid, { mu: r.mu!, sigma: r.sigma! }]),
  );
  const ratingOf = (uid: string) => before.get(uid) ?? rating();

  const after = new Map<string, Rating>();
  if (!breakdown.early) {
    // Teams rate as teams; free-for-all is one team per player. Lower rank is better, ties share.
    const groups = breakdown.teams
      ? breakdown.teams.map((t) => players.filter((p) => p.team === t.team))
      : players.map((p) => [p]);
    const rated = rate(
      groups.map((g) => g.map((p) => ratingOf(p.uid))),
      { rank: breakdown.teams ? breakdown.teams.map((t) => t.rank) : players.map((p) => p.rank) },
    );
    groups.forEach((g, i) => g.forEach((p, j) => after.set(p.uid, rated[i][j])));
  }

  const matchId = crypto.randomUUID();
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO matches (id, room_code, seed, team_mode, started_at, ended_at, ended_early, events_json)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    ).bind(
      matchId,
      code,
      end.seed,
      breakdown.teams ? 1 : 0,
      end.startedAt,
      end.endedAt,
      breakdown.early ? 1 : 0,
      JSON.stringify(breakdown.timeline.map((t) => (live.has(t.by) ? t : { ...t, by: null }))),
    ),
  ];
  const ratings: Ratings = {};
  for (const p of players) {
    const kept = live.has(p.uid);
    const next = kept ? after.get(p.uid) : undefined;
    const ordAfter = next ? ordinal(next) : null;
    const ordBefore = next ? ordinal(ratingOf(p.uid)) : null;
    stmts.push(
      env.DB.prepare(
        `INSERT INTO match_players (match_id, uid, team_id, sets, misses, rank, local_date,
           rating_before, rating_after)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
      ).bind(
        matchId,
        kept ? p.uid : null,
        p.team,
        p.sets,
        p.misses,
        p.rank,
        end.localDates[p.uid],
        ordBefore,
        ordAfter,
      ),
    );
    if (!kept) continue;
    stmts.push(...typeStatsWrites(p.uid, end.stats[p.uid], env));
    if (!next) continue;
    ratings[p.uid] = { after: Math.round(ordAfter!), before: Math.round(ordBefore!) };
    stmts.push(
      env.DB.prepare(
        `INSERT INTO ratings (uid, mu, sigma, games) VALUES (?1, ?2, ?3, 1)
         ON CONFLICT (uid) DO UPDATE SET mu = excluded.mu, sigma = excluded.sigma, games = games + 1`,
      ).bind(p.uid, next.mu, next.sigma),
    );
  }
  await env.DB.batch(stmts);
  return breakdown.early ? null : ratings;
}
