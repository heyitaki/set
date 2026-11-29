import { env } from "cloudflare:workers";
import { dailySeed, findAllBoard, isSet, newSeed } from "@set/core";
import { describe, expect, it } from "vitest";
import { api, changingLog, drillLog, findAllLog, result, submit } from "./play";

const DAY_MS = 86_400_000;

const rows = (sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .all<Record<string, unknown>>()
    .then((r) => r.results);

const takes = async (uid: string) =>
  (await rows("SELECT COALESCE(SUM(takes), 0) AS n FROM type_stats WHERE uid = ?", uid))[0].n;

const leaderboard = (uid: string, path: string) =>
  api(uid, path).then((r) =>
    r.json<{ entries: { rank: number; uid: string }[]; me: { rank: number } | null }>(),
  );

describe("batch submit", () => {
  it("replays every mode, acknowledges each id, and stores the derived result", async () => {
    const full = newSeed("full");
    const trial = newSeed("trial60");
    const fa = newSeed("findall");
    const isset = newSeed("isset");
    const third = newSeed("third", 6);
    const subs = [
      result(full, changingLog(full)),
      result(trial, changingLog(trial, 500, 60_000)),
      result(fa, findAllLog(fa)),
      result(isset, drillLog(isset, 15)),
      result(third, drillLog(third, 20)),
    ];
    const res = await submit("sub", ...subs);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ acked: subs.map((s) => s.id) });

    const stored = await rows(
      "SELECT id, validated, score, misses, duration_ms, mean_ms FROM results WHERE uid = 'sub'",
    );
    const byId = Object.fromEntries(stored.map((r) => [r.id, r]));
    const fullEvents = subs[0].events as { t: number }[];
    expect(byId[subs[0].id]).toMatchObject({
      validated: 1,
      duration_ms: fullEvents[fullEvents.length - 1].t,
    });
    expect(byId[subs[1].id]).toMatchObject({ validated: 1, duration_ms: 60_000, score: 120 });
    expect(byId[subs[2].id]).toMatchObject({ validated: 1, misses: 0 });
    expect(byId[subs[3].id]).toMatchObject({ validated: 1, score: 15, misses: 5, mean_ms: 1000 });
    expect(byId[subs[4].id]).toMatchObject({ validated: 1, score: 20 });
    expect(await takes("sub")).toBeGreaterThan(0);
  });

  it("stores a rejected log with validated = 0 and still counts its type stats", async () => {
    const fa = newSeed("findall");
    const log = findAllLog(fa);
    const bad = result(fa, log.slice(0, -1));
    expect(await (await submit("rej", bad)).json()).toEqual({ acked: [bad.id] });
    expect(await rows("SELECT validated FROM results WHERE id = ?", bad.id)).toEqual([
      { validated: 0 },
    ]);
    expect(await takes("rej")).toBe(log.length - 1);
  });

  it("rejects a malformed batch with 400 and stores nothing", async () => {
    const fa = newSeed("findall");
    const good = result(fa, findAllLog(fa));
    for (const bad of [
      { ...good, mode: "bogus" },
      { ...good, seed: "findall:short" },
      { ...good, mode: "full" },
      { ...good, events: "nope" },
      { ...good, localDate: "yesterday" },
      { ...good, id: "" },
      { ...good, guestUpload: "yes" },
    ]) {
      const res = await submit("mal", good, bad);
      expect(res.status, JSON.stringify(bad).slice(0, 80)).toBe(400);
    }
    expect((await api("mal", "/results", "POST", { results: [] })).status).toBe(400);
    expect((await api("mal", "/results", "POST", null)).status).toBe(400);
    expect(await rows("SELECT id FROM results WHERE uid = 'mal'")).toEqual([]);
  });

  it("is idempotent by client id: a replayed sync stores and counts once", async () => {
    const fa = newSeed("findall");
    const r = result(fa, findAllLog(fa), { guestUpload: true });
    expect(await (await submit("idem", r)).json()).toEqual({ acked: [r.id] });
    const once = await takes("idem");
    expect(await (await submit("idem", r, r)).json()).toEqual({ acked: [r.id, r.id] });
    expect(await rows("SELECT id FROM results WHERE uid = 'idem'")).toHaveLength(1);
    expect(await takes("idem")).toBe(once);
  });

  it("a failure between the insert and its derived writes leaves nothing; the retry stores one", async () => {
    await env.DB.exec(
      "CREATE TRIGGER inject BEFORE INSERT ON type_stats WHEN NEW.uid = 'inj' BEGIN SELECT RAISE(ABORT, 'injected'); END",
    );
    const seed = dailySeed(new Date());
    const r = result(seed, findAllLog(seed));
    expect(await (await submit("inj", r)).json()).toEqual({ acked: [] });
    expect(await rows("SELECT id FROM results WHERE id = ?", r.id)).toEqual([]);
    expect(await rows("SELECT uid FROM daily_entries WHERE uid = 'inj'")).toEqual([]);
    expect(await takes("inj")).toBe(0);

    await env.DB.exec("DROP TRIGGER inject");
    expect(await (await submit("inj", r)).json()).toEqual({ acked: [r.id] });
    expect(await (await submit("inj", r)).json()).toEqual({ acked: [r.id] });
    expect(await rows("SELECT validated FROM results WHERE id = ?", r.id)).toEqual([
      { validated: 1 },
    ]);
    expect(await rows("SELECT result_id FROM daily_entries WHERE uid = 'inj'")).toEqual([
      { result_id: r.id },
    ]);
    expect(await takes("inj")).toBe(findAllBoard(seed).k);
  });
});

describe("daily leaderboard", () => {
  const today = dailySeed(new Date());
  const date = today.slice(6);

  it("takes only the first submitted attempt, and only if it validates", async () => {
    const log = findAllLog(today, 1200);
    // d1's first attempt validates; a faster second attempt stays history.
    await submit("d1", result(today, log));
    await submit("d1", result(today, findAllLog(today, 1000)));
    // d2's first attempt is rejected, so its valid second attempt cannot enter either.
    await submit("d2", result(today, log.slice(0, -1)));
    await submit("d2", result(today, findAllLog(today, 1000)));
    // d3 is slower than d1.
    await submit("d3", result(today, findAllLog(today, 1400)));

    const board = await leaderboard("d2", `/daily/${date}/leaderboard`);
    const order = board.entries.map((e) => e.uid).filter((u) => ["d1", "d2", "d3"].includes(u));
    expect(order).toEqual(["d1", "d3"]);
    expect(board.me).toBeNull();
    expect(await rows("SELECT duration_ms FROM daily_entries WHERE uid = 'd1'")).toEqual([
      { duration_ms: 1200 * log.length },
    ]);
  });

  it("orders by duration, then misses, then earlier submission", async () => {
    const seed = dailySeed(new Date(Date.now() - DAY_MS));
    const { board } = findAllBoard(seed);
    const log = findAllLog(seed, 3500);
    // A wrong claim at t=1; the first take at 3500 ms is past its lockout, so the duration matches.
    const c = board.findIndex((x, i) => i > 1 && !isSet(board[0], board[1], x));
    const withMiss = [{ cards: [board[0], board[1], board[c]], t: 1 }, ...log];
    await submit("o1", result(seed, withMiss));
    await submit("o2", result(seed, log));
    await submit("o3", result(seed, log));
    await submit("o4", result(seed, findAllLog(seed, 3000)));
    const board2 = await leaderboard("o1", `/daily/${seed.slice(6)}/leaderboard`);
    const order = board2.entries.map((e) => e.uid).filter((u) => /^o\d$/.test(u));
    expect(order).toEqual(["o4", "o2", "o3", "o1"]);
  });

  it("accepts yesterday's daily inside the grace window and drops older ones", async () => {
    const yesterday = dailySeed(new Date(Date.now() - DAY_MS));
    const older = dailySeed(new Date(Date.now() - 2 * DAY_MS));
    await submit("g1", result(yesterday, findAllLog(yesterday)));
    await submit("g1", result(older, findAllLog(older)));
    expect(
      await rows("SELECT utc_date FROM daily_entries WHERE uid = 'g1' ORDER BY utc_date"),
    ).toEqual([{ utc_date: yesterday.slice(6) }]);
    expect(await rows("SELECT validated FROM results WHERE uid = 'g1'")).toHaveLength(2);
  });

  it("drops a daily dated more than a day ahead of UTC", async () => {
    const tomorrow = dailySeed(new Date(Date.now() + DAY_MS));
    const later = dailySeed(new Date(Date.now() + 2 * DAY_MS));
    await submit("fu", result(tomorrow, findAllLog(tomorrow)));
    await submit("fu", result(later, findAllLog(later)));
    expect(await rows("SELECT utc_date FROM daily_entries WHERE uid = 'fu'")).toEqual([
      { utc_date: tomorrow.slice(6) },
    ]);
  });

  it("keeps guest uploads off, and a guest daily is not the first attempt", async () => {
    await submit("gu", result(today, findAllLog(today), { guestUpload: true }));
    expect(await rows("SELECT uid FROM daily_entries WHERE uid = 'gu'")).toEqual([]);
    const signedIn = result(today, findAllLog(today, 1000));
    await submit("gu", signedIn);
    expect(await rows("SELECT result_id FROM daily_entries WHERE uid = 'gu'")).toEqual([
      { result_id: signedIn.id },
    ]);
  });

  it("friends tab shows only the caller and accepted friends", async () => {
    const seed = dailySeed(new Date(Date.now() - DAY_MS));
    for (const u of ["fa", "fb", "fc", "fd"]) await submit(u, result(seed, findAllLog(seed)));
    await env.DB.prepare(
      `INSERT INTO friendships (user_a, user_b, status, requested_by, created_at) VALUES
       ('fa', 'fb', 'accepted', 'fa', 0), ('fa', 'fc', 'pending', 'fa', 0)`,
    ).run();
    const path = `/daily/${seed.slice(6)}/leaderboard?tab=friends`;
    const mine = await leaderboard("fa", path);
    expect(mine.entries.map((e) => e.uid).sort()).toEqual(["fa", "fb"]);
    expect(mine.me).toMatchObject({ uid: "fa" });
    const theirs = await leaderboard("fb", path);
    expect(theirs.entries.map((e) => e.uid).sort()).toEqual(["fa", "fb"]);
  });
});

describe("challenges", () => {
  const create = (uid: string, body: unknown) =>
    api(uid, "/challenges", "POST", body).then(async (r) => ({
      status: r.status,
      body: await r.json<{ id: string; mode: string; seed: string; url: string }>(),
    }));

  it("creates a fresh challenge that guests can fetch without auth", async () => {
    await api("ch1", "/me/username", "PUT", { username: "creator1" });
    const { status, body } = await create("ch1", { mode: "findall", targetMask: 3 });
    expect(status).toBe(201);
    expect(body.id).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    expect(body.seed).toMatch(/^findall:[A-Z2-9]{12}:m3$/);
    expect(body.url).toBe(`https://set.example/c/${body.id}`);

    const res = await api(null, `/challenges/${body.id}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...body, creator: "creator1" });
    expect((await api(null, "/challenges/NOPENOPE")).status).toBe(404);
    // Everything else about challenges stays authenticated.
    expect((await api(null, `/challenges/${body.id}/leaderboard`)).status).toBe(401);
    expect((await api(null, "/challenges", "POST", { mode: "full" })).status).toBe(401);
  });

  it("rejects the daily, bad masks, and unknown modes", async () => {
    for (const body of [
      { mode: "daily" },
      { mode: "bogus" },
      { mode: "full", targetMask: 3 },
      { mode: "findall", targetMask: 16 },
      {},
    ]) {
      expect((await create("ch2", body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("holds each player's validated first attempt, ordered per mode", async () => {
    const { body: c } = await create("t0", { mode: "trial60" });
    const play = (gap: number, extra = {}) =>
      result(c.seed, changingLog(c.seed, gap, 60_000), { challengeId: c.id, ...extra });
    await submit("t1", play(1200)); // 50 sets
    await submit("t1", play(1000)); // faster second attempt: history only
    await submit("t2", play(1000)); // 60 sets
    await submit("t3", play(1000, { guestUpload: true })); // guest upload: never on a board
    await submit("t4", result(c.seed, [{ cards: [0, 1, 2], t: 70_000 }], { challengeId: c.id }));
    const board = await leaderboard("t1", `/challenges/${c.id}/leaderboard`);
    expect(board.entries.map((e) => [e.uid, e.rank])).toEqual([
      ["t2", 1],
      ["t1", 2],
    ]);
    expect(board.me).toMatchObject({ rank: 2, score: 50 });
    expect((await api("t1", "/challenges/NOPENOPE/leaderboard")).status).toBe(404);
  });

  it("orders drills by correct answers, then mean ms", async () => {
    const { body: c } = await create("q0", { mode: "isset" });
    const play = (correct: number, gap: number) =>
      result(c.seed, drillLog(c.seed, correct, gap), { challengeId: c.id });
    await submit("q1", play(18, 900));
    await submit("q2", play(19, 1500));
    await submit("q3", play(18, 800));
    const board = await leaderboard("q1", `/challenges/${c.id}/leaderboard`);
    expect(board.entries.map((e) => e.uid)).toEqual(["q2", "q3", "q1"]);
  });

  it("a result with another seed does not use up the challenge's first attempt", async () => {
    const { body: c } = await create("ms0", { mode: "trial60" });
    const other = newSeed("trial60");
    await submit("ms1", result(other, changingLog(other, 1000, 60_000), { challengeId: c.id }));
    const r = result(c.seed, changingLog(c.seed, 1000, 60_000), { challengeId: c.id });
    await submit("ms1", r);
    expect(await rows("SELECT result_id FROM challenge_entries WHERE uid = 'ms1'")).toEqual([
      { result_id: r.id },
    ]);
  });

  it("Share as challenge falls back to the sent seed for a result the server never got", async () => {
    const seed = newSeed("full");
    const { status, body: c } = await create("lo", { resultId: "never-uploaded", seed });
    expect(status).toBe(201);
    expect(c.seed).toBe(seed);
    expect(await rows("SELECT uid FROM challenge_entries WHERE challenge_id = ?", c.id)).toEqual(
      [],
    );
    const daily = dailySeed(new Date());
    expect((await create("lo", { resultId: "never-uploaded", seed: daily })).status).toBe(400);
    expect((await create("lo", { resultId: "never-uploaded", seed: "junk" })).status).toBe(404);
  });

  it("Share as challenge reuses the result's seed and enters it if it validated", async () => {
    const seed = newSeed("full");
    const r = result(seed, changingLog(seed));
    await submit("sh", r);
    const { status, body: c } = await create("sh", { resultId: r.id });
    expect(status).toBe(201);
    expect(c).toMatchObject({ mode: "full", seed });
    const board = await leaderboard("sh", `/challenges/${c.id}/leaderboard`);
    expect(board.me).toMatchObject({ rank: 1, uid: "sh" });
    // The creator's later play is not a first attempt.
    await submit("sh", result(seed, changingLog(seed, 1000), { challengeId: c.id }));
    expect(await rows("SELECT result_id FROM challenge_entries WHERE uid = 'sh'")).toEqual([
      { result_id: r.id },
    ]);
    // Sharing that result again returns the same challenge.
    expect((await create("sh", { resultId: r.id })).body.id).toBe(c.id);

    // A rejected source creates the challenge but no entry.
    const bad = result(seed, changingLog(seed).slice(0, 3));
    await submit("sh2", bad);
    const { body: c2 } = await create("sh2", { resultId: bad.id });
    expect((await leaderboard("sh2", `/challenges/${c2.id}/leaderboard`)).entries).toEqual([]);

    expect((await create("other", { resultId: r.id })).status).toBe(404);
    const daily = dailySeed(new Date());
    const d = result(daily, findAllLog(daily));
    await submit("sh3", d);
    expect((await create("sh3", { resultId: d.id })).status).toBe(400);
  });

  it("send returns only recipients who are accepted friends", async () => {
    const { body: c } = await create("sa", { mode: "full" });
    await env.DB.prepare(
      `INSERT INTO friendships (user_a, user_b, status, requested_by, created_at) VALUES
       ('sa', 'sb', 'accepted', 'sa', 0), ('sa', 'sc', 'pending', 'sa', 0)`,
    ).run();
    const res = await api("sa", `/challenges/${c.id}/send`, "POST", { uids: ["sb", "sc", "sz"] });
    expect(await res.json()).toEqual({ sent: ["sb"] });
    expect((await api("sa", `/challenges/${c.id}/send`, "POST", { uids: "sb" })).status).toBe(400);
    expect((await api("sa", "/challenges/NOPENOPE/send", "POST", { uids: [] })).status).toBe(404);
  });
});
