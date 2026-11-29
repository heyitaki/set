import { env } from "cloudflare:workers";
import { dailySeed, newSeed } from "@set/core";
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
const rows = (sql: string) =>
  env.DB.prepare(sql)
    .all()
    .then((r) => r.results);

async function match(id: string, startedAt: number, endedAt: number, uids: string[]) {
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO matches (id, room_code, seed, team_mode, started_at, ended_at, ended_early, events_json)
       VALUES (?1, 'WXYZ', 's', 0, ?2, ?3, 0, '[]')`,
    ).bind(id, startedAt, endedAt),
    ...uids.map((uid, i) =>
      env.DB.prepare(
        `INSERT INTO match_players (match_id, uid, team_id, sets, misses, rank, local_date, rating_before, rating_after)
         VALUES (?1, ?2, NULL, 7, 0, ?3, ?4, 0, 1.4)`,
      ).bind(id, uid, i + 1, today),
    ),
  ]);
}
const today = new Date().toISOString().slice(0, 10);

const empty = {
  activity: [],
  multiplayer: { games: 0, rating: null, ratingHistory: [], setsPerGame: null, wins: 0 },
  trends: [],
  weakness: { overallRate: null, practice: [] },
};

it("is empty for a player with no games", async () => {
  const s = await stats("nobody");
  expect(s).toMatchObject(empty);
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

it("DELETE /stats starts only the caller's stats over and keeps shared records", async () => {
  const fa = newSeed("findall");
  const daily = dailySeed(new Date());
  const before = Date.now() - 60_000;
  await submit(
    "rs",
    result(fa, findAllLog(fa), { localDate: today, startedAt: before }),
    result(daily, findAllLog(daily), { localDate: today, startedAt: before }),
  );
  await match("rm1", before, before, ["rs", "rs-friend"]);
  await env.DB.exec(
    "INSERT INTO ratings (uid, mu, sigma, games) VALUES ('rs', 26, 7, 1), ('rs-friend', 24, 7, 1)",
  );
  // The friend has counters of their own.
  const friendSeed = newSeed("findall");
  await submit("rs-friend", result(friendSeed, findAllLog(friendSeed), { localDate: today }));
  const friendBefore = await stats("rs-friend");
  expect(friendBefore.weakness.overallRate).not.toBeNull();
  const kept = () =>
    Promise.all(
      ["results", "match_players", "daily_entries"].map((t) =>
        rows(`SELECT * FROM ${t} WHERE uid = 'rs' ORDER BY rowid`),
      ),
    );
  const keptBefore = await kept();
  expect(keptBefore.every((r) => r.length > 0)).toBe(true);
  expect((await stats("rs")).trends).not.toHaveLength(0);

  expect(await (await api("rs", "/stats", "DELETE")).json()).toEqual({ reset: true });
  expect(await stats("rs")).toMatchObject(empty);
  // Other players' stats, the shared match's seats, and the leaderboard entry are untouched.
  expect(await stats("rs-friend")).toEqual(friendBefore);
  expect(await kept()).toEqual(keptBefore);
  const board = await api("rs", `/daily/${daily.slice("daily:".length)}/leaderboard`);
  expect(JSON.stringify(await board.json())).toContain('"uid":"rs"');

  // A game played before the reset and uploaded after it stays out (another device's queue).
  const late = newSeed("findall");
  await submit("rs", result(late, findAllLog(late), { localDate: today, startedAt: before }));
  expect(await stats("rs")).toMatchObject(empty);

  // Games played after it count, a match too, and a second reset starts over again.
  const tick = () => new Promise((r) => setTimeout(r, 5));
  await tick();
  const fa2 = newSeed("findall");
  await submit("rs", result(fa2, findAllLog(fa2), { localDate: today, startedAt: Date.now() }));
  await match("rm2", Date.now(), Date.now(), ["rs", "rs-friend"]);
  // Still running at the reset: it started before.
  await match("rm3", before, Date.now(), ["rs", "rs-friend"]);
  const after = await stats("rs");
  expect(after.trends).toMatchObject([
    { games: 1, localDate: today, mode: "findall" },
    { games: 1, localDate: today, mode: "multiplayer" },
  ]);
  expect(after.activity).toEqual([{ games: 2, localDate: today }]);
  expect(after.multiplayer).toMatchObject({ games: 1 });
  expect(after.multiplayer.ratingHistory).toHaveLength(1);
  expect(after.weakness.overallRate).toBe(1);
  for (let i = 0; i < 2; i++) {
    expect((await api("rs", "/stats", "DELETE")).status).toBe(200);
    expect(await stats("rs")).toMatchObject(empty);
  }
});

it("a reset's cutoff covers every stored game and never moves back", async () => {
  const ahead = Date.now() + 60_000;
  await match("rc1", ahead, ahead, ["rc"]);
  await api("rc", "/stats", "DELETE");
  const cutoff = () => rows("SELECT reset_at FROM stats_resets WHERE uid = 'rc'");
  // Another machine's clock ran ahead when it stored the match.
  expect(await cutoff()).toEqual([{ reset_at: ahead }]);
  // A later cutoff already committed (concurrent resets can commit out of order).
  await env.DB.exec(`UPDATE stats_resets SET reset_at = ${ahead + 1} WHERE uid = 'rc'`);
  await api("rc", "/stats", "DELETE");
  expect(await cutoff()).toEqual([{ reset_at: ahead + 1 }]);
  // The same for a result stored with a later clock.
  const fa = newSeed("findall");
  await submit("rc", result(fa, findAllLog(fa)));
  await env.DB.exec(`UPDATE results SET received_at = ${ahead + 2} WHERE uid = 'rc'`);
  await api("rc", "/stats", "DELETE");
  expect(await cutoff()).toEqual([{ reset_at: ahead + 2 }]);
});

it("a reset committing while a result uploads leaves nothing of it behind", async () => {
  // The reset lands between the upload's clock read and its write; the phone's clock runs ahead.
  await env.DB.exec(
    `CREATE TRIGGER late_reset BEFORE INSERT ON results WHEN NEW.uid = 'lu' BEGIN INSERT INTO stats_resets VALUES ('lu', NEW.received_at + 1); END`,
  );
  const fa = newSeed("findall");
  await submit(
    "lu",
    result(fa, findAllLog(fa), { localDate: today, startedAt: Date.now() + 60_000 }),
  );
  await env.DB.exec("DROP TRIGGER late_reset");
  expect(await rows("SELECT id FROM results WHERE uid = 'lu'")).toHaveLength(1);
  expect(await stats("lu")).toMatchObject({
    activity: [],
    trends: [],
    weakness: { overallRate: null },
  });
});

it("a phone whose clock is ahead counts games by the server's clock", async () => {
  const send = (uid: string, hours: number, startedAgo: number) => {
    const fa = newSeed("findall");
    const clock = Date.now() + hours * 3_600_000;
    return api(uid, "/results", "POST", {
      results: [result(fa, findAllLog(fa), { localDate: today, startedAt: clock - startedAgo })],
      sentAt: clock,
    });
  };
  const uid = "skew-ahead";
  await env.DB.exec(`INSERT INTO stats_resets VALUES ('${uid}', ${Date.now() - 1000})`);
  await send(uid, 2, 100_000);
  expect((await stats(uid)).activity).toEqual([]);
  await send(uid, 2, 0);
  expect((await stats(uid)).activity).toEqual([{ games: 1, localDate: today }]);
});

it.each([
  ["a phone clock running behind", 2 * 3_600_000],
  ["a delayed upload with a correct clock", 90_000],
])("%s leaves pre-reset games excluded", async (_, delay) => {
  const uid = `late-${delay}`;
  const now = Date.now();
  const sentAt = now - delay;
  const startedAt = sentAt - 10_000;
  const fa = newSeed("findall");
  await env.DB.exec(`INSERT INTO stats_resets VALUES ('${uid}', ${now - 80_000})`);
  await api(uid, "/results", "POST", {
    results: [result(fa, findAllLog(fa), { localDate: today, startedAt })],
    sentAt,
  });
  expect(await rows(`SELECT started_at FROM results WHERE uid = '${uid}'`)).toEqual([
    { started_at: startedAt },
  ]);
  expect((await stats(uid)).activity).toEqual([]);
});

it("a deleted account gets no reset row back", async () => {
  // Games but no username yet, so no users row.
  const fa = newSeed("findall");
  await submit("gone", result(fa, findAllLog(fa)));
  await api("gone", "/stats", "DELETE");
  await api("gone", "/me", "DELETE");
  expect(await rows("SELECT * FROM stats_resets WHERE uid = 'gone'")).toEqual([]);
  // A reset from before the deletion arrives after it.
  expect((await api("gone", "/stats", "DELETE")).status).toBe(200);
  expect(await rows("SELECT * FROM stats_resets WHERE uid = 'gone'")).toEqual([]);
  // A Worker from before the table deletes the users row only.
  await env.DB.exec("INSERT INTO users (uid, username, created_at) VALUES ('gone', 'gone', 0)");
  await api("gone", "/stats", "DELETE");
  expect(await rows("SELECT * FROM stats_resets WHERE uid = 'gone'")).toHaveLength(1);
  await env.DB.exec("DELETE FROM users WHERE uid = 'gone'");
  expect(await rows("SELECT * FROM stats_resets WHERE uid = 'gone'")).toEqual([]);

  // An old Worker deletes an account with results but no users row.
  await submit("gone-old", result(fa, findAllLog(fa)));
  await api("gone-old", "/stats", "DELETE");
  expect(await rows("SELECT * FROM users WHERE uid = 'gone-old'")).toEqual([]);
  expect(await rows("SELECT * FROM stats_resets WHERE uid = 'gone-old'")).toHaveLength(1);
  await env.DB.exec("DELETE FROM results WHERE uid = 'gone-old'");
  await env.DB.exec("DELETE FROM users WHERE uid = 'gone-old'");
  expect(await rows("SELECT * FROM stats_resets WHERE uid = 'gone-old'")).toEqual([]);
});

it("a reset by an account with no rows yet applies to games uploaded later", async () => {
  // No username and no games: only the reset row records it.
  const before = Date.now() - 60_000;
  await api("fresh", "/stats", "DELETE");
  const fa = newSeed("findall");
  const r = result(fa, findAllLog(fa), { localDate: today, startedAt: before });
  expect(await (await submit("fresh", r)).json()).toEqual({ acked: [r.id] });
  // Stored, for its leaderboard entry, but not counted.
  expect(await rows("SELECT id FROM results WHERE uid = 'fresh'")).toEqual([{ id: r.id }]);
  expect(await stats("fresh")).toMatchObject({ activity: [], trends: [] });
});

it("an account signing in again after deletion keeps only games started since", async () => {
  // The Firebase user can survive DELETE /me, so the same uid comes back.
  const before = Date.now() - 60_000;
  await api("back", "/me", "DELETE");
  await new Promise((r) => setTimeout(r, 5));
  const [old, fa] = [newSeed("findall"), newSeed("findall")];
  const stale = result(old, findAllLog(old), { localDate: today, startedAt: before });
  const fresh = result(fa, findAllLog(fa), { localDate: today, startedAt: Date.now() });
  expect(await (await submit("back", stale, fresh)).json()).toEqual({
    acked: [stale.id, fresh.id],
  });
  expect(await rows("SELECT id FROM results WHERE uid = 'back'")).toEqual([{ id: fresh.id }]);
  expect((await stats("back")).activity).toEqual([{ games: 1, localDate: today }]);
  await api("back", "/stats", "DELETE");
  expect(await rows("SELECT uid FROM stats_resets WHERE uid = 'back'")).toEqual([{ uid: "back" }]);
});

it("DELETE /stats needs a signed-in caller", async () => {
  expect((await api(null, "/stats", "DELETE")).status).toBe(401);
});
