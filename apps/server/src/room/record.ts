import { ordinal, rate, rating, type Rating } from "openskill";
import type { Env } from "../index";
import { typeStatsWrites } from "../results";
import { afterReset } from "../stats";
import type { GameEnd } from "./reducer";

export type Ratings = Record<string, { after: number; before: number }>;

const RECORD_ATTEMPTS = 3;

/**
 * The game-end write (reqs 22, 23, 30): `matches`, `match_players`, `ratings`, and
 * total and daily type stats in one D1 batch. A uid with no `users` row is a deleted account:
 * its seat is stored with uid NULL, its timeline takes with `by` null, and it gets no
 * user-keyed write, though it still sits in the `rate` call so the others' ranks are unchanged.
 * An early end is stored unrated. `matchId` is stable across retries: a match already stored
 * writes nothing. Returns the saved rating changes as rounded ordinals for `game_over`, or null
 * for an early end or an already stored match.
 *
 * Another room can rate the same players between this read and write (a retry overlapping a
 * new game), so each rating write checks the row's presence, games, mu, and sigma. After a reset,
 * games counts up from 1 again, and ties can repeat mu with a different sigma. A mismatch aborts
 * the batch and the whole read-rate-write runs again on the newer ratings. A player who reset
 * their stats after the game started keeps no rating or type stats from it.
 */
export async function recordGame(
  code: string,
  end: GameEnd,
  matchId: string,
  env: Env,
): Promise<Ratings | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await recordOnce(code, end, matchId, env);
    } catch (e) {
      if (attempt === RECORD_ATTEMPTS) throw e;
    }
  }
}

async function recordOnce(
  code: string,
  end: GameEnd,
  matchId: string,
  env: Env,
): Promise<Ratings | null> {
  const { breakdown } = end;
  const players = breakdown.players;
  const uids = players.map((p) => p.uid);
  const marks = uids.map(() => "?").join(",");
  const [users, stored, done] = await env.DB.batch<{
    games?: number;
    mu?: number;
    sigma?: number;
    uid: string;
  }>([
    // An account deleted since the game started stays out even when it has been made again, as
    // the results_deleted_account trigger keeps such a solo game out.
    env.DB.prepare(
      `SELECT uid FROM users WHERE uid IN (${marks})
         AND uid NOT IN (SELECT uid FROM deleted_accounts WHERE deleted_at >= ?)`,
    ).bind(...uids, end.startedAt),
    env.DB.prepare(`SELECT uid, mu, sigma, games FROM ratings WHERE uid IN (${marks})`).bind(
      ...uids,
    ),
    env.DB.prepare("SELECT 1 FROM matches WHERE id = ?").bind(matchId),
  ]);
  if (done.results.length) return null;
  const live = new Set(users.results.map((r) => r.uid));
  const before = new Map<string, Rating>(
    stored.results.map((r) => [r.uid, { mu: r.mu!, sigma: r.sigma! }]),
  );
  const ratingOf = (uid: string) => before.get(uid) ?? rating();
  const gamesRead = new Map(stored.results.map((r) => [r.uid, r.games!]));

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
  const ratingWrites = new Map<string, number>();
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
    stmts.push(
      ...typeStatsWrites(p.uid, end.stats[p.uid], end.startedAt, end.localDates[p.uid], env),
    );
    if (!next) continue;
    ratings[p.uid] = { after: Math.round(ordAfter!), before: Math.round(ordBefore!) };
    stmts.push(
      // The version check: a row inserted with NULL mu fails NOT NULL and aborts the batch.
      // Compared loosely, so a value rounded on its way through D1 still matches.
      env.DB.prepare(
        `INSERT INTO ratings (uid, mu, sigma) SELECT ?1, NULL, NULL
         WHERE COALESCE((SELECT games IS NOT ?2 OR ABS(mu - ?3) > 1e-9 OR ABS(sigma - ?4) > 1e-9
           FROM ratings WHERE uid = ?1), ?2 IS NOT NULL)`,
      ).bind(
        p.uid,
        gamesRead.get(p.uid) ?? null,
        before.get(p.uid)?.mu ?? null,
        before.get(p.uid)?.sigma ?? null,
      ),
      env.DB.prepare(
        `INSERT INTO ratings (uid, mu, sigma, games) SELECT ?1, ?2, ?3, 1 WHERE ${afterReset("?4")}
         ON CONFLICT (uid) DO UPDATE SET mu = excluded.mu, sigma = excluded.sigma, games = games + 1`,
      ).bind(p.uid, next.mu, next.sigma, end.startedAt),
    );
    ratingWrites.set(p.uid, stmts.length - 1);
  }
  // An account deleted after the read above would get its rows back from this batch, so the
  // batch ends by re-applying req 30's anonymization to any uid whose users row is now gone.
  const liveUids = uids.filter((u) => live.has(u));
  if (liveUids.length) {
    const gone = `uid IN (${liveUids.map(() => "?").join(",")}) AND uid NOT IN (SELECT uid FROM users)`;
    stmts.push(
      env.DB.prepare(
        `UPDATE match_players SET uid = NULL, rating_before = NULL, rating_after = NULL
         WHERE ${gone} AND match_id = ?`,
      ).bind(...liveUids, matchId),
      env.DB.prepare(`DELETE FROM ratings WHERE ${gone}`).bind(...liveUids),
      env.DB.prepare(`DELETE FROM type_stats WHERE ${gone}`).bind(...liveUids),
      ...liveUids.map((u) =>
        env.DB.prepare(
          `UPDATE matches SET events_json = replace(events_json, '"by":"' || ?2 || '"', '"by":null')
           WHERE id = ?1 AND ?2 NOT IN (SELECT uid FROM users)`,
        ).bind(matchId, u),
      ),
    );
  }
  const writes = await env.DB.batch(stmts);
  for (const [uid, i] of ratingWrites) if (!writes[i].meta.changes) delete ratings[uid];
  return breakdown.early ? null : ratings;
}
