import { env } from "cloudflare:workers";
import { newSeed } from "@trios/core";
import { expect, it } from "vitest";
import { api, drillLog, findAllLog, result, submit } from "./play";

interface Stats {
  activity: { games: number; localDate: string }[];
  multiplayer: {
    games: number;
    rating: number | null;
    ratingHistory: { at: number; rating: number }[];
    setsPerGame: number | null;
    wins: number;
  };
  trends: Record<string, unknown>[];
  weakness: { overallRate: number | null; practice: number[]; rows: { takes: number }[] };
}

const stats = (uid: string) => api(uid, "/stats").then((r) => r.json<Stats>());
const today = new Date().toISOString().slice(0, 10);

it("is empty for a player with no games", async () => {
  const s = await stats("nobody");
  expect(s).toMatchObject({
    activity: [],
    multiplayer: { games: 0, rating: null, ratingHistory: [], setsPerGame: null, wins: 0 },
    trends: [],
    weakness: { overallRate: null, practice: [] },
  });
  expect(s.weakness.rows).toHaveLength(15);
});

it("aggregates trends, weakness, multiplayer, and activity", async () => {
  const fa = newSeed("findall");
  const fa2 = newSeed("findall");
  const isset = newSeed("isset");
  await submit(
    "st",
    result(fa, findAllLog(fa, 500), { localDate: today }),
    result(fa2, findAllLog(fa2, 1000), { localDate: today }),
    result(isset, drillLog(isset, 10), { localDate: today }),
    // Rejected: off the trends, still counted as activity.
    result(fa, [], { localDate: today }),
  );
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO matches (id, room_code, seed, team_mode, started_at, ended_at, ended_early, events_json)
       VALUES ('m1', 'ABCD', 's', 0, 0, 100, 0, '[]'), ('m2', 'ABCD', 's', 0, 200, 300, 0, '[]')`,
    ),
    env.DB.prepare(
      `INSERT INTO match_players (match_id, uid, team_id, sets, misses, rank, local_date, rating_before, rating_after)
       VALUES ('m1', 'st', NULL, 9, 0, 1, ?1, 0, 1.4), ('m2', 'st', NULL, 3, 1, 2, ?1, 1.4, 0.6)`,
    ).bind(today),
    env.DB.prepare("INSERT INTO ratings (uid, mu, sigma, games) VALUES ('st', 26, 7, 2)"),
  ]);

  const s = await stats("st");
  const findall = s.trends.find((t) => t.mode === "findall");
  const fullLen = (seed: string) => findAllLog(seed).length;
  expect(findall).toMatchObject({ games: 2, localDate: today });
  expect(findall?.minDurationMs).toBe(Math.min(500 * fullLen(fa), 1000 * fullLen(fa2)));
  expect(s.trends.find((t) => t.mode === "isset")).toMatchObject({ maxScore: 10, avgMeanMs: 1000 });
  expect(s.trends.find((t) => t.mode === "multiplayer")).toMatchObject({
    games: 2,
    maxScore: 9,
    avgScore: 6,
  });
  expect(s.multiplayer).toEqual({
    games: 2,
    rating: 5,
    ratingHistory: [
      { at: 100, rating: 1 },
      { at: 300, rating: 1 },
    ],
    setsPerGame: 6,
    wins: 1,
  });
  expect(s.activity).toEqual([{ games: 6, localDate: today }]);
  const takes = s.weakness.rows.reduce((a, r) => a + r.takes, 0);
  expect(takes).toBe(fullLen(fa) + fullLen(fa2));
  // The rejected empty log still adds its board's opportunities, with no takes (req 32).
  expect(s.weakness.overallRate).toBe(takes / (takes + fullLen(fa)));
});
