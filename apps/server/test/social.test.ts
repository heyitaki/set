import {
  createExecutionContext,
  createScheduledController,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { dailySeed, newSeed } from "@set/core";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import worker from "../src/index";
import type { PushData } from "../src/push";
import { api, changingLog, findAllLog, result, submit } from "./play";
import { authHeader } from "./tokens";

const rows = (sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .all<Record<string, unknown>>()
    .then((r) => r.results);

interface Sent {
  data: PushData;
  to: string;
}

/** The mocked Expo push service: records sends and answers with configurable tickets and receipts. */
let sent: Sent[];
let ticketFor: (to: string) => object;
let receipts: Record<string, object>;
let receiptRequests: string[][];
let tickets = 0;

beforeEach(() => {
  sent = [];
  receipts = {};
  receiptRequests = [];
  ticketFor = () => ({ status: "ok", id: `tk${++tickets}` });
  const real = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith("https://expo.test/push/")) return real(input, init);
    const body = JSON.parse(String(init?.body));
    if (url.endsWith("/send")) {
      sent.push(...(body as Sent[]));
      return Response.json({ data: (body as Sent[]).map((m) => ticketFor(m.to)) });
    }
    receiptRequests.push(body.ids);
    return Response.json({ data: receipts });
  });
});
afterEach(() => vi.restoreAllMocks());

const token = (uid: string) => `ExponentPushToken[${uid}]`;

/** A signed-in user with a username and one registered device. */
async function user(uid: string) {
  await api(uid, "/me/username", "PUT", { username: uid });
  expect((await api(uid, "/push-tokens", "PUT", { token: token(uid) })).status).toBe(200);
}

const pushesTo = (uid: string) => sent.filter((m) => m.to === token(uid)).map((m) => m.data);

async function befriend(a: string, b: string) {
  await api(a, "/friends", "POST", { username: b });
  await api(b, `/friends/${a}/accept`, "POST");
}

describe("friends", () => {
  it("request, accept, list, and remove, with a push for the request and the accept", async () => {
    await user("fr_a");
    await user("fr_b");
    const req = await api("fr_a", "/friends", "POST", { username: "FR_B" });
    expect(req.status).toBe(201);
    expect(await req.json()).toEqual({ uid: "fr_b", status: "pending" });
    expect(pushesTo("fr_b")).toEqual([{ type: "friend_request", uid: "fr_a" }]);
    // A repeat request is idempotent and pushes nothing new.
    expect(await (await api("fr_a", "/friends", "POST", { username: "fr_b" })).json()).toEqual({
      uid: "fr_b",
      status: "pending",
    });
    expect(sent).toHaveLength(1);

    const list = (uid: string) => api(uid, "/friends").then((r) => r.json());
    expect(await list("fr_a")).toEqual({
      friends: [],
      incoming: [],
      outgoing: [{ uid: "fr_b", username: "fr_b" }],
    });
    expect(await list("fr_b")).toMatchObject({ incoming: [{ uid: "fr_a", username: "fr_a" }] });

    // Only the recipient can accept.
    expect((await api("fr_a", "/friends/fr_b/accept", "POST")).status).toBe(404);
    expect((await api("fr_b", "/friends/fr_a/accept", "POST")).status).toBe(200);
    expect(pushesTo("fr_a")).toEqual([{ type: "friend_accept", uid: "fr_b" }]);
    expect(await list("fr_a")).toEqual({
      friends: [{ uid: "fr_b", username: "fr_b" }],
      incoming: [],
      outgoing: [],
    });

    expect((await api("fr_b", "/friends/fr_a", "DELETE")).status).toBe(200);
    expect(await list("fr_a")).toEqual({ friends: [], incoming: [], outgoing: [] });
  });

  it("a request back to a pending requester accepts it; decline removes the request", async () => {
    await user("mu_a");
    await user("mu_b");
    await user("mu_c");
    await api("mu_a", "/friends", "POST", { username: "mu_b" });
    const back = await api("mu_b", "/friends", "POST", { username: "mu_a" });
    expect(await back.json()).toEqual({ uid: "mu_a", status: "accepted" });
    expect(pushesTo("mu_a")).toEqual([{ type: "friend_accept", uid: "mu_b" }]);

    await api("mu_c", "/friends", "POST", { username: "mu_a" });
    await api("mu_a", "/friends/mu_c", "DELETE");
    expect(
      await rows("SELECT * FROM friendships WHERE user_a = 'mu_a' AND user_b = 'mu_c'"),
    ).toEqual([]);
  });

  it("rejects self, unknown usernames, and callers without a username", async () => {
    await user("rj_a");
    expect((await api("rj_a", "/friends", "POST", { username: "rj_a" })).status).toBe(400);
    expect((await api("rj_a", "/friends", "POST", { username: "nobody_here" })).status).toBe(404);
    expect((await api("rj_a", "/friends", "POST", {})).status).toBe(400);
    expect((await api("rj_nameless", "/friends", "POST", { username: "rj_a" })).status).toBe(409);
  });

  it("searches usernames by prefix, excluding the caller, with _ matched literally", async () => {
    for (const u of ["sr_x", "srxy", "sr_me"]) await user(u);
    const search = (q: string) =>
      api("sr_me", `/users/search?q=${q}`).then((r) => r.json<{ users: { uid: string }[] }>());
    expect((await search("SR_")).users.map((u) => u.uid)).toEqual(["sr_x"]);
    expect((await search("sr")).users.map((u) => u.uid)).toEqual(["sr_x", "srxy"]);
    expect((await api("sr_me", "/users/search?q=a%25")).status).toBe(400);
  });
});

describe("push", () => {
  it("rejects malformed tokens and moves a token to the uid that registers it", async () => {
    expect((await api("pt_a", "/push-tokens", "PUT", { token: "nope" })).status).toBe(400);
    await api("pt_a", "/push-tokens", "PUT", { token: "ExpoPushToken[shared]" });
    await api("pt_b", "/push-tokens", "PUT", { token: "ExpoPushToken[shared]" });
    expect(await rows("SELECT uid FROM push_tokens WHERE token = 'ExpoPushToken[shared]'")).toEqual(
      [{ uid: "pt_b" }],
    );
    await api("pt_b", "/push-tokens", "DELETE", { token: "ExpoPushToken[shared]" });
    expect(await rows("SELECT uid FROM push_tokens WHERE token = 'ExpoPushToken[shared]'")).toEqual(
      [],
    );
  });

  it("room invite goes only to accepted friends", async () => {
    for (const u of ["ri_host", "ri_f", "ri_x"]) await user(u);
    await befriend("ri_host", "ri_f");
    sent = [];
    const res = await api("ri_host", "/rooms/AB23/invite", "POST", { uids: ["ri_f", "ri_x"] });
    expect(await res.json()).toEqual({ sent: ["ri_f"] });
    expect(sent.map((m) => [m.to, m.data])).toEqual([
      [token("ri_f"), { type: "room_invite", code: "AB23" }],
    ]);
    expect((await api("ri_host", "/rooms/0OIL/invite", "POST", { uids: [] })).status).toBe(404);
  });

  it("challenge received goes to the chosen friends", async () => {
    for (const u of ["cr_a", "cr_b"]) await user(u);
    await befriend("cr_a", "cr_b");
    sent = [];
    const c = await (
      await api("cr_a", "/challenges", "POST", { mode: "full" })
    ).json<{
      id: string;
    }>();
    await api("cr_a", `/challenges/${c.id}/send`, "POST", { uids: ["cr_b"] });
    expect(pushesTo("cr_b")).toEqual([{ type: "challenge_received", challengeId: c.id }]);
  });

  it("challenge beaten goes to the creator only when a new entry ranks above theirs", async () => {
    for (const u of ["cb_c", "cb_slow", "cb_fast", "cb_early"]) await user(u);
    const seed = newSeed("trial60");
    const c = await (
      await api("cb_c", "/challenges", "POST", { mode: "trial60" })
    ).json<{
      id: string;
      seed: string;
    }>();
    const play = (gap: number) =>
      result(c.seed, changingLog(c.seed, gap, 60_000), { challengeId: c.id });
    expect(seed).not.toBe(c.seed);

    // No creator entry yet: no push.
    await submit("cb_early", play(1100));
    expect(pushesTo("cb_c")).toEqual([]);

    await submit("cb_c", play(1200)); // 50 sets
    await submit("cb_slow", play(1500)); // 40 sets: below the creator
    expect(pushesTo("cb_c")).toEqual([]);
    await submit("cb_fast", play(1000)); // 60 sets: above
    expect(pushesTo("cb_c")).toEqual([{ type: "challenge_beaten", challengeId: c.id }]);
    // A later, better attempt by cb_slow is history only and pushes nothing.
    await submit("cb_slow", play(1000));
    expect(pushesTo("cb_c")).toHaveLength(1);
  });

  it("a failing push service never fails the request", async () => {
    for (const u of ["pf_a", "pf_b"]) await user(u);
    ticketFor = () => {
      throw new Error("down");
    };
    expect((await api("pf_a", "/friends", "POST", { username: "pf_b" })).status).toBe(201);
  });

  it("a DeviceNotRegistered ticket deletes the token at send time", async () => {
    for (const u of ["dn_a", "dn_b"]) await user(u);
    ticketFor = () => ({ status: "error", details: { error: "DeviceNotRegistered" } });
    await api("dn_a", "/friends", "POST", { username: "dn_b" });
    expect(await rows("SELECT * FROM push_tokens WHERE uid = 'dn_b'")).toEqual([]);
    expect(await rows("SELECT * FROM push_tickets WHERE token = ?", token("dn_b"))).toEqual([]);
  });

  it("the cron checks receipts older than 15 minutes and cleans up", async () => {
    const now = Date.now();
    const old = now - 16 * 60_000;
    await env.DB.prepare(
      `INSERT INTO push_tokens (token, uid, updated_at) VALUES ('ExpoPushToken[gone]', 'rc', 0),
         ('ExpoPushToken[fine]', 'rc', 0), ('ExpoPushToken[wait]', 'rc', 0)`,
    ).run();
    await env.DB.prepare(
      `INSERT INTO push_tickets (ticket_id, token, created_at) VALUES
         ('t_gone', 'ExpoPushToken[gone]', ?1), ('t_fine', 'ExpoPushToken[fine]', ?1),
         ('t_pending', 'ExpoPushToken[wait]', ?1), ('t_expired', 'ExpoPushToken[wait]', ?2),
         ('t_new', 'ExpoPushToken[fine]', ?3)`,
    )
      .bind(old, now - 25 * 3600_000, now)
      .run();
    receipts = {
      t_gone: { status: "error", details: { error: "DeviceNotRegistered" } },
      t_fine: { status: "ok" },
    };
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: "*/30 * * * *" }), env, ctx);
    await waitOnExecutionContext(ctx);

    expect(receiptRequests.flat().sort()).toEqual(["t_expired", "t_fine", "t_gone", "t_pending"]);
    expect(
      (
        await rows(
          "SELECT ticket_id FROM push_tickets WHERE token LIKE 'ExpoPushToken[%' ORDER BY ticket_id",
        )
      ).map((r) => r.ticket_id),
    ).toEqual(["t_new", "t_pending"]);
    expect(
      (await rows("SELECT token FROM push_tokens WHERE uid = 'rc' ORDER BY token")).map(
        (r) => r.token,
      ),
    ).toEqual(["ExpoPushToken[fine]", "ExpoPushToken[wait]"]);
  });
});

describe("account deletion", () => {
  it("deletes the user's rows and anonymizes the shared ones", async () => {
    for (const u of ["del", "del_f"]) await user(u);
    await befriend("del", "del_f");
    const c = await (
      await api("del", "/challenges", "POST", { mode: "full" })
    ).json<{
      id: string;
      seed: string;
    }>();
    await submit("del", result(c.seed, changingLog(c.seed), { challengeId: c.id }));
    await env.DB.batch([
      env.DB.prepare("INSERT INTO ratings (uid, mu, sigma, games) VALUES ('del', 25, 8, 1)"),
      env.DB.prepare(
        `INSERT INTO match_players (match_id, uid, sets, misses, rank, local_date) VALUES
           ('dm', 'del', 3, 0, 1, '2026-11-20'), ('dm', 'del_f', 2, 0, 2, '2026-11-20')`,
      ),
      env.DB.prepare(
        "INSERT INTO daily_entries (utc_date, uid, result_id, duration_ms, misses, received_at) VALUES ('2026-11-20', 'del', 'x', 1, 0, 0)",
      ),
    ]);
    await api("del", "/stats", "DELETE");
    expect(await rows("SELECT * FROM stats_resets WHERE uid = 'del'")).toHaveLength(1);
    expect(await (await api("del", "/me", "DELETE")).json()).toEqual({ deleted: true });

    for (const table of [
      "users",
      "push_tokens",
      "results",
      "type_stats",
      "type_stats_daily",
      "ratings",
      "stats_resets",
      "daily_entries",
      "challenge_entries",
    ]) {
      expect(await rows(`SELECT * FROM ${table} WHERE uid = 'del'`), table).toEqual([]);
    }
    expect(await rows("SELECT * FROM friendships WHERE user_a = 'del' OR user_b = 'del'")).toEqual(
      [],
    );
    expect(await rows("SELECT uid FROM match_players WHERE match_id = 'dm' ORDER BY uid")).toEqual([
      { uid: null },
      { uid: "del_f" },
    ]);
    const after = await exports.default.fetch(`http://x/challenges/${c.id}`);
    expect(await after.json()).toMatchObject({ id: c.id, creator: null });
    expect(await rows("SELECT creator_uid FROM challenges WHERE id = ?", c.id)).toEqual([
      { creator_uid: null },
    ]);
  });

  it("deletes the user's per-type counters, total and per day", async () => {
    const fa = newSeed("findall");
    await submit("del_c", result(fa, findAllLog(fa)));
    const counters = () =>
      Promise.all(
        ["type_stats", "type_stats_daily"].map((t) =>
          rows(`SELECT 1 FROM ${t} WHERE uid = 'del_c'`),
        ),
      );
    expect(await counters()).not.toContainEqual([]);
    await api("del_c", "/me", "DELETE");
    expect(await counters()).toEqual([[], []]);
  });

  const today = () => new Date().toISOString().slice(0, 10);
  const userTables = [
    "users",
    "results",
    "type_stats",
    "daily_entries",
    "challenge_entries",
    "stats_resets",
    "ratings",
  ];
  const userRows = (uid: string) =>
    Promise.all(
      userTables.map(async (t) => [
        t,
        (await rows(`SELECT 1 FROM ${t} WHERE uid = ?`, uid)).length,
      ]),
    ).then(Object.fromEntries);
  const noRows = Object.fromEntries(userTables.map((t) => [t, 0]));

  it("an upload of games started before the deletion is acked and stores nothing", async () => {
    await user("late");
    const fa = newSeed("findall");
    await submit("late", result(fa, findAllLog(fa), { startedAt: Date.now() - 120_000 }));
    const before = Date.now() - 60_000;
    expect((await api("late", "/me", "DELETE")).status).toBe(200);
    // Another device's queue: a daily (a leaderboard entry) and a plain game.
    const daily = dailySeed(new Date());
    const queued = [
      result(daily, findAllLog(daily), { localDate: today(), startedAt: before }),
      result(fa, findAllLog(fa), { localDate: today(), startedAt: before }),
    ];
    expect(await (await submit("late", ...queued)).json()).toEqual({
      acked: queued.map((q) => q.id),
    });
    expect(await userRows("late")).toEqual(noRows);
    // A reset sent before the deletion arrives after it.
    expect((await api("late", "/stats", "DELETE")).status).toBe(200);
    expect(await userRows("late")).toEqual(noRows);
    // A repeated deletion keeps one record, never moved back.
    const later = Date.now() + 3_600_000;
    await env.DB.exec(`UPDATE deleted_accounts SET deleted_at = ${later} WHERE uid = 'late'`);
    await api("late", "/me", "DELETE");
    expect(await rows("SELECT deleted_at FROM deleted_accounts WHERE uid = 'late'")).toEqual([
      { deleted_at: later },
    ]);
  });

  it("a game started while the deletion's batch waits is refused once it commits", async () => {
    // The Worker under test shares this env: hold DELETE /me's batch until the upload's is sent.
    // Each side polls flags on its own timers. A promise resolved inside a Worker request would
    // resume the test in that request's I/O context, and timers set there (this file's next
    // test, vitest's timeout) die with the request: the run hangs with nothing left to fire.
    const batch = env.DB.batch.bind(env.DB);
    const tick = () => new Promise((r) => setTimeout(r, 1));
    let calls = 0;
    let released = false;
    let deletionDone = false;
    // A spy, so afterEach restores it even when a timeout leaves this test stuck.
    vi.spyOn(env.DB, "batch").mockImplementation((async (stmts: D1PreparedStatement[]) => {
      if (++calls === 1) {
        try {
          while (!released) await tick();
          return await batch(stmts);
        } finally {
          deletionDone = true;
        }
      }
      released = true;
      while (!deletionDone) await tick();
      return batch(stmts);
    }) as typeof env.DB.batch);
    // Frees the deletion however the test ends, a timeout included: vitest runs this hook even
    // when the test body is still suspended.
    onTestFinished(() => {
      released = true;
    });
    const deleted = api("held", "/me", "DELETE");
    // The upload starts only once DELETE /me's batch is the one waiting.
    await vi.waitFor(() => expect(calls).toBe(1), { interval: 1, timeout: 4000 });
    // Started after DELETE /me was sent, so only a deletion time read as its batch runs refuses it.
    await new Promise((r) => setTimeout(r, 5));
    const fa = newSeed("findall");
    const r = result(fa, findAllLog(fa), { localDate: today(), startedAt: Date.now() });
    const res = await api("held", "/results", "POST", { results: [r], sentAt: Date.now() });
    // The upload's batch is the one that freed the deletion.
    expect(calls).toBe(2);
    expect((await deleted).status).toBe(200);
    expect(await res.json()).toEqual({ acked: [r.id] });
    expect(await rows("SELECT 1 FROM results WHERE uid = 'held'")).toEqual([]);
  });

  it("a result the deletion erased never stores again, even from a Worker clock ahead", async () => {
    const fa = newSeed("findall");
    const r = result(fa, findAllLog(fa), { localDate: today(), startedAt: Date.now() + 30_000 });
    await submit("erased", r);
    await env.DB.exec(
      `UPDATE results SET received_at = ${Date.now() + 60_000} WHERE uid = 'erased'`,
    );
    await api("erased", "/me", "DELETE");
    // Later than D1's clock at the deletion, so only the erased result's received_at refuses it.
    await new Promise((r) => setTimeout(r, 5));
    // Its response was lost, so the device sends it again.
    expect(await (await submit("erased", r)).json()).toEqual({ acked: [r.id] });
    expect(await rows("SELECT 1 FROM results WHERE uid = 'erased'")).toEqual([]);
  });

  describe("an upload that looks newer than the deletion", () => {
    const HOUR = 3_600_000;
    const plain = (startedAt: number) => {
      const fa = newSeed("findall");
      return result(fa, findAllLog(fa), { localDate: today(), startedAt });
    };
    const stored = async (uid: string) =>
      (await rows("SELECT id FROM results WHERE uid = ? ORDER BY rowid", uid)).map((r) => r.id);
    /** Uploads from a sign-in at `signedIn` (epoch ms, null: a token without one); returns the acked ids. */
    const upload = async (
      uid: string,
      signedIn: number | null,
      sentAt: number | undefined,
      ...results: unknown[]
    ) => {
      const auth_time = signedIn === null ? undefined : Math.floor(signedIn / 1000);
      const res = await exports.default.fetch("http://x/results", {
        method: "POST",
        headers: authHeader(uid, { auth_time }),
        body: JSON.stringify({ results, sentAt }),
      });
      return ((await res.json()) as { acked: string[] }).acked;
    };
    /** Deletes `uid`'s account `ago` ms ago and returns when. */
    const deleteMe = async (uid: string, ago = 0) => {
      await api(uid, "/me", "DELETE");
      await rows("UPDATE deleted_accounts SET deleted_at = deleted_at - ? WHERE uid = ?", ago, uid);
      const [{ deleted_at }] = await rows("SELECT * FROM deleted_accounts WHERE uid = ?", uid);
      await new Promise((r) => setTimeout(r, 5));
      return deleted_at as number;
    };

    // Each game started 40 s before the deletion, which was 60 s ago. `now` is the server's clock.
    it.each([
      [
        "a clock corrected before the upload",
        (now: number) => [now - 100_000 + 2 * HOUR, now],
        false,
      ],
      [
        "an app that does not send its clock",
        (now: number) => [now - 100_000 + 2 * HOUR, undefined],
        false,
      ],
      [
        "a clock ahead and a slow upload",
        (now: number) => [now - 100_000 + 2 * HOUR, now - 70_000 + 2 * HOUR],
        false,
      ],
      [
        "a clock ahead and a quick upload",
        (now: number) => [now - 100_000 + 2 * HOUR, now + 2 * HOUR],
        true,
      ],
      ["a correct clock", (now: number) => [now - 100_000, now], true],
    ] as const)("keeps an erased game out: %s", async (name, times, acked) => {
      const uid = `erased-${name}`;
      const deletedAt = await deleteMe(uid, 60_000);
      const [startedAt, sentAt] = times(Date.now());
      const game = plain(startedAt!);
      const error = vi.spyOn(console, "error");

      // Unacknowledged, the phone keeps it: from the times alone it could be a new game.
      expect(await upload(uid, deletedAt - HOUR, sentAt, game)).toEqual(acked ? [game.id] : []);
      expect(error).not.toHaveBeenCalled();
      expect(await userRows(uid)).toEqual(noRows);
    });

    it.each([
      ["in the same second", 0],
      ["on a clock 3 s behind the database's", -3000],
      ["later", 60_000],
      ["at a time the token does not say", null],
    ])("stores new games, whatever the phone's clock, after a sign-in %s", async (name, after) => {
      const uid = `again-${name}`;
      const deletedAt = await deleteMe(uid);
      const signedIn = after === null ? null : deletedAt + after;
      const now = Date.now();
      const games = [now, now + 2 * HOUR, now + 2 * HOUR, now + 2 * HOUR].map(plain);
      const sentAt = [now, now, undefined, now + 2 * HOUR];
      for (const [i, g] of games.entries())
        expect(await upload(uid, signedIn, sentAt[i], g)).toEqual([g.id]);
      expect(await stored(uid)).toEqual(games.map((g) => g.id));
    });

    it("stores new games at once from an old sign-in on a phone with a correct clock", async () => {
      // The phone that deleted the account can stay signed in: its confirm step was never
      // finished, or the reply to DELETE /me was lost.
      const deletedAt = await deleteMe("half");
      const now = Date.now();
      const [exact, near, far] = [plain(now), plain(now + 3000), plain(now + 10_000)];
      expect(await upload("half", deletedAt - HOUR, now, exact)).toEqual([exact.id]);
      // An ordinary clock difference is not a wrong clock.
      expect(await upload("half", deletedAt - HOUR, now + 3000, near)).toEqual([near.id]);
      expect(await upload("half", deletedAt - HOUR, now + 10_000, far)).toEqual([]);
      expect(await stored("half")).toEqual([exact.id, near.id]);
    });

    it("a waiting game holds up no other, and stores after the next sign-in", async () => {
      const deletedAt = await deleteMe("mixed", 60_000);
      const old = deletedAt - HOUR;
      const now = Date.now();
      const waiting = plain(now + 2 * HOUR);
      const [before, first, second] = [plain(deletedAt - 1), plain(now - 20_000), plain(now)];
      expect(await upload("mixed", old, now, waiting, before, first)).toEqual([
        before.id,
        first.id,
      ]);
      expect(await upload("mixed", old, now, waiting, second)).toEqual([second.id]);
      expect(await stored("mixed")).toEqual([first.id, second.id]);
      // An app that sends no clock: all its new games wait, and those from before are dropped.
      expect(await upload("mixed", old, undefined, waiting, before)).toEqual([before.id]);
      expect(await upload("mixed", now, undefined, waiting)).toEqual([waiting.id]);
      expect(await stored("mixed")).toEqual([first.id, second.id, waiting.id]);
    });

    it("an account never deleted stores every game, whatever its sign-in and clock", async () => {
      await deleteMe("someone-else");
      const now = Date.now();
      const games = [now, now + 2 * HOUR, now + 2 * HOUR].map(plain);
      const sentAt = [now + 2 * HOUR, now, undefined];
      for (const [i, g] of games.entries())
        expect(await upload("kept", 0, sentAt[i], g)).toEqual([g.id]);
      expect(await stored("kept")).toEqual(games.map((g) => g.id));
    });

    it("a stats reset from a sign-in older than the deletion works as before", async () => {
      const deletedAt = await deleteMe("reset");
      const reset = () =>
        exports.default.fetch("http://x/stats", {
          method: "DELETE",
          headers: authHeader("reset", { auth_time: Math.floor(deletedAt / 1000) - 3600 }),
        });
      expect((await reset()).status).toBe(200);
      expect(await userRows("reset")).toEqual(noRows);
      const now = Date.now();
      const game = plain(now);
      await upload("reset", now, now, game);
      expect((await reset()).status).toBe(200);
      expect(await userRows("reset")).toEqual({ ...noRows, results: 1, stats_resets: 1 });
    });
  });
});
