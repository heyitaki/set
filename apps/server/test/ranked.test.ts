import { env } from "cloudflare:workers";
import { dailySeed, newSeed } from "@set/core";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { api, changingLog, drillLog, findAllLog, result, submit } from "./play";

// Ranked starts and the pace floor (spec .claude/specs/ranked-start.md, reqs 1-4).

const DAY_MS = 86_400_000;

const rows = (sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .all<Record<string, unknown>>()
    .then((r) => r.results);

const today = dailySeed(new Date());
const date = today.slice("daily:".length);

const startDaily = (uid: string | null, resultId: unknown, d = date) =>
  api(uid, `/daily/${d}/start`, "POST", { resultId });
const startChallenge = (uid: string, c: { id: string; seed: string }, resultId: unknown) =>
  api(uid, `/challenges/${c.id}/start`, "POST", { resultId, seed: c.seed });

const dailyEntry = (uid: string, d = date) =>
  rows("SELECT result_id FROM daily_entries WHERE uid = ? AND utc_date = ?", uid, d);
const challengeEntry = (uid: string, id: string) =>
  rows("SELECT result_id FROM challenge_entries WHERE uid = ? AND challenge_id = ?", uid, id);
const starts = (uid: string) =>
  rows("SELECT key, result_id FROM ranked_starts WHERE uid = ? ORDER BY key", uid);

async function challenge(uid: string, mode: string) {
  const res = await api(uid, "/challenges", "POST", { mode });
  return res.json<{ id: string; seed: string }>();
}

describe("start endpoint", () => {
  it("stores the first start per player and key, and later starts change nothing", async () => {
    expect((await startDaily("st1", "game-a")).status).toBe(204);
    expect(await starts("st1")).toEqual([{ key: today, result_id: "game-a" }]);
    expect((await startDaily("st1", "game-a")).status).toBe(204);
    expect((await startDaily("st1", "game-b")).status).toBe(204);
    expect(await starts("st1")).toEqual([{ key: today, result_id: "game-a" }]);
    // Another player's start is their own.
    await startDaily("st2", "game-c");
    expect(await starts("st2")).toEqual([{ key: today, result_id: "game-c" }]);

    const c = await challenge("st0", "findall");
    expect((await startChallenge("st1", c, "game-d")).status).toBe(204);
    await startChallenge("st1", c, "game-e");
    expect(await starts("st1")).toEqual([
      { key: `challenge:${c.id}`, result_id: "game-d" },
      { key: today, result_id: "game-a" },
    ]);
  });

  it("stores nothing, and still replies 204, outside the window, for an impossible date or an unknown challenge", async () => {
    const tooOld = dailySeed(new Date(Date.now() - 2 * DAY_MS)).slice(6);
    const tooNew = dailySeed(new Date(Date.now() + 2 * DAY_MS)).slice(6);
    for (const d of [tooOld, tooNew, "2026-02-30"])
      expect((await startDaily("sw", "game-x", d)).status, d).toBe(204);
    expect(
      (await startChallenge("sw", { id: "NOPENOPE", seed: "findall:ABCDEFGHJKMN" }, "game-y"))
        .status,
    ).toBe(204);
    // A crafted link tags another board with a real challenge: the start must not use it up.
    const c = await challenge("sw0", "findall");
    await startChallenge("sw", { id: c.id, seed: newSeed("findall") }, "off-board");
    expect(await starts("sw")).toEqual([]);
    // Yesterday and tomorrow are inside the window.
    const yesterday = dailySeed(new Date(Date.now() - DAY_MS)).slice(6);
    await startDaily("sw", "game-z", yesterday);
    expect(await starts("sw")).toEqual([{ key: `daily:${yesterday}`, result_id: "game-z" }]);
  });

  it("stores nothing for an impossible date inside its normalized date's window", async () => {
    // Only Date: 2026-02-30 parses as 2026-03-02, inside today's window, so parseSeed must refuse it.
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.setSystemTime(new Date("2026-03-01T12:00:00Z"));
    expect((await startDaily("sd", "game-x", "2026-02-30")).status).toBe(204);
    expect(await starts("sd")).toEqual([]);
  });

  it("refuses a malformed body with 400 and a guest with 401", async () => {
    for (const body of [null, {}, { resultId: "" }, { resultId: 5 }, { resultId: "a b" }]) {
      const res = await api("sm", `/daily/${date}/start`, "POST", body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect((await startDaily("sm", "x".repeat(65))).status).toBe(400);
    const c = await challenge("sm0", "findall");
    expect((await api("sm", `/challenges/${c.id}/start`, "POST", { resultId: "g" })).status).toBe(
      400,
    );
    expect((await startDaily(null, "game-a")).status).toBe(401);
    expect(await starts("sm")).toEqual([]);
  });
});

describe("start rule", () => {
  it("Daily: a matching start ranks, a start held by another game does not", async () => {
    const r = result(today, findAllLog(today, 1000));
    await startDaily("ru1", r.id);
    await submit("ru1", r);
    expect(await dailyEntry("ru1")).toEqual([{ result_id: r.id }]);

    // Quit and replay: the first game's start holds the key.
    await startDaily("ru2", "quit-game");
    const replay = result(today, findAllLog(today, 1000));
    await startDaily("ru2", replay.id);
    await submit("ru2", replay);
    expect(await dailyEntry("ru2")).toEqual([]);
    expect(await rows("SELECT validated FROM results WHERE id = ?", replay.id)).toEqual([
      { validated: 1 },
    ]);
  });

  it("Daily: no start row (old app, lost start) ranks; a result before its start keeps its entry", async () => {
    const old = result(today, findAllLog(today, 1000));
    await submit("ru3", old);
    expect(await dailyEntry("ru3")).toEqual([{ result_id: old.id }]);

    const early = result(today, findAllLog(today, 1000));
    await submit("ru4", early);
    await startDaily("ru4", early.id);
    expect(await dailyEntry("ru4")).toEqual([{ result_id: early.id }]);
  });

  it("Daily: a later result with its own start still loses to an earlier result", async () => {
    const first = result(today, findAllLog(today, 2000));
    await submit("ru5", first);
    const second = result(today, findAllLog(today, 1000));
    await startDaily("ru5", second.id);
    await submit("ru5", second);
    expect(await dailyEntry("ru5")).toEqual([{ result_id: first.id }]);
  });

  it("challenge: a matching start ranks, another game's start does not, no start ranks", async () => {
    const c = await challenge("cr0", "findall");
    const play = () => result(c.seed, findAllLog(c.seed, 1000), { challengeId: c.id });

    const a = play();
    await startChallenge("cr1", c, a.id);
    await submit("cr1", a);
    expect(await challengeEntry("cr1", c.id)).toEqual([{ result_id: a.id }]);

    await startChallenge("cr2", c, "quit-game");
    const b = play();
    await submit("cr2", b);
    expect(await challengeEntry("cr2", c.id)).toEqual([]);

    const d = play();
    await submit("cr3", d);
    expect(await challengeEntry("cr3", c.id)).toEqual([{ result_id: d.id }]);
  });

  it("a batch of 100 challenge results writes exactly the entries the starts allow", async () => {
    const seeds = Array.from({ length: 100 }, () => newSeed("findall"));
    const ids = seeds.map((_, i) => `B${String(i).padStart(7, "0")}`);
    const subs = seeds.map((s, i) => result(s, findAllLog(s, 1000), { challengeId: ids[i] }));
    await env.DB.batch(
      seeds.flatMap((s, i) => [
        env.DB.prepare(
          "INSERT INTO challenges (id, creator_uid, mode, seed, created_at) VALUES (?, 'bx0', 'findall', ?, 0)",
        ).bind(ids[i], s),
        env.DB.prepare("INSERT INTO ranked_starts (key, uid, result_id) VALUES (?, 'bx', ?)").bind(
          `challenge:${ids[i]}`,
          i % 2 ? "another-game" : subs[i].id,
        ),
      ]),
    );
    const res = await submit("bx", ...subs);
    expect(await res.json()).toEqual({ acked: subs.map((s) => s.id) });
    const entered = await rows("SELECT result_id FROM challenge_entries WHERE uid = 'bx'");
    expect(entered.map((e) => e.result_id).sort()).toEqual(
      subs
        .filter((_, i) => i % 2 === 0)
        .map((s) => s.id)
        .sort(),
    );
  });

  it("account deletion removes the player's starts and no one else's", async () => {
    await startDaily("rdel", "game-1");
    await startDaily("rkeep", "game-2");
    await api("rdel", "/me", "DELETE");
    expect(await starts("rdel")).toEqual([]);
    expect(await starts("rkeep")).toHaveLength(1);
  });
});

describe("pace floor", () => {
  it("Daily: 999 ms per set is stored and validated but unranked; 1000 ms per set ranks", async () => {
    const yesterday = dailySeed(new Date(Date.now() - DAY_MS));
    const fast = result(yesterday, findAllLog(yesterday, 999));
    await submit("pf1", fast);
    expect(await rows("SELECT validated FROM results WHERE id = ?", fast.id)).toEqual([
      { validated: 1 },
    ]);
    expect(await dailyEntry("pf1", yesterday.slice(6))).toEqual([]);
    // Type stats still count the unranked game.
    expect(
      (await rows("SELECT SUM(takes) AS n FROM type_stats WHERE uid = 'pf1'"))[0].n,
    ).toBeGreaterThan(0);

    const ok = result(yesterday, findAllLog(yesterday, 1000));
    await submit("pf2", ok);
    expect(await dailyEntry("pf2", yesterday.slice(6))).toEqual([{ result_id: ok.id }]);
  });

  it("timed trials: 60 sets in trial60 ranks, 61 does not; 181 in trial180 does not", async () => {
    const t60 = await challenge("pt0", "trial60");
    const at60 = (gap: number) =>
      result(t60.seed, changingLog(t60.seed, gap, 60_000), { challengeId: t60.id });
    await submit("pt1", at60(1000)); // 60 sets
    const fast60 = at60(983); // 61 sets
    await submit("pt2", fast60);
    expect(await rows("SELECT validated FROM results WHERE id = ?", fast60.id)).toEqual([
      { validated: 1 },
    ]);
    expect(await challengeEntry("pt1", t60.id)).toHaveLength(1);
    expect(await challengeEntry("pt2", t60.id)).toEqual([]);

    const t180 = await challenge("pt0", "trial180");
    const fast180 = result(t180.seed, changingLog(t180.seed, 994, 180_000), {
      challengeId: t180.id,
    });
    await submit("pt3", fast180);
    expect(await rows("SELECT validated FROM results WHERE id = ?", fast180.id)).toEqual([
      { validated: 1 },
    ]);
    expect(await challengeEntry("pt3", t180.id)).toEqual([]);
  });

  it("drills: 299 ms per answer is unranked, 300 ranks", async () => {
    const c = await challenge("pd0", "isset");
    const fast = result(c.seed, drillLog(c.seed, 20, 299), { challengeId: c.id });
    await submit("pd1", fast);
    expect(await rows("SELECT validated FROM results WHERE id = ?", fast.id)).toEqual([
      { validated: 1 },
    ]);
    await submit("pd2", result(c.seed, drillLog(c.seed, 20, 300), { challengeId: c.id }));
    expect(await challengeEntry("pd1", c.id)).toEqual([]);
    expect(await challengeEntry("pd2", c.id)).toHaveLength(1);
  });

  it("Share as challenge: a source above the floor enters, one under it does not, nor a later play", async () => {
    const seed = newSeed("findall");
    const ok = result(seed, findAllLog(seed, 1000));
    await submit("ps1", ok);
    const c1 = await (
      await api("ps1", "/challenges", "POST", { resultId: ok.id })
    ).json<{
      id: string;
    }>();
    expect(await challengeEntry("ps1", c1.id)).toEqual([{ result_id: ok.id }]);

    const seed2 = newSeed("findall");
    const fast = result(seed2, findAllLog(seed2, 500));
    await submit("ps2", fast);
    expect(await rows("SELECT validated FROM results WHERE id = ?", fast.id)).toEqual([
      { validated: 1 },
    ]);
    const c2 = await (
      await api("ps2", "/challenges", "POST", { resultId: fast.id })
    ).json<{
      id: string;
      seed: string;
    }>();
    expect(await challengeEntry("ps2", c2.id)).toEqual([]);
    await submit("ps2", result(c2.seed, findAllLog(c2.seed, 1000), { challengeId: c2.id }));
    expect(await challengeEntry("ps2", c2.id)).toEqual([]);
  });
});
