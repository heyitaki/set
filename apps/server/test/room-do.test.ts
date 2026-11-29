import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { CODE_ALPHABET, emptyTypeStats, isSet, setsOn } from "@set/core";
import { rate, rating } from "openskill";
import { getServerByName } from "partyserver";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { recordGame } from "../src/room/record";
import type { GameEnd, RoomState, ServerMsg } from "../src/room/reducer";
import { EMPTY_GAME_MS, EMPTY_LOBBY_MS, type RoomDO } from "../src/room/room-do";
import { authHeader, claims, emulatorToken, rsaFixture } from "./tokens";

type Msg<T extends ServerMsg["type"]> = Extract<ServerMsg, { type: T }>;

/** A test WebSocket client that records every message and the close code. */
class Client {
  closed: Promise<number>;
  msgs: ServerMsg[] = [];
  private read = new Set<number>();
  private wake = () => {};

  constructor(
    public uid: string,
    public ws: WebSocket,
  ) {
    this.closed = new Promise((resolve) =>
      ws.addEventListener("close", (e) => {
        resolve(e.code);
        this.wake();
      }),
    );
    ws.addEventListener("message", (e) => {
      this.msgs.push(JSON.parse(e.data as string));
      this.wake();
    });
    ws.accept();
  }

  get lastV(): number {
    return Math.max(0, ...this.msgs.map((m) => ("v" in m ? m.v : 0)));
  }

  claim(cards: number[], seq = 1) {
    this.send({ cards, seq, type: "claim" });
    return this.next("claim_result");
  }

  close() {
    this.ws.close(1000);
  }

  async join() {
    this.send({ localDate: "2026-11-23", type: "join" });
    return this.next("room_state");
  }

  /** The oldest unread message of `type`; other types stay unread. */
  async next<T extends ServerMsg["type"]>(type: T, timeoutMs = 3000): Promise<Msg<T>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const i = this.msgs.findIndex((m, j) => m.type === type && !this.read.has(j));
      if (i >= 0) {
        this.read.add(i);
        return this.msgs[i] as Msg<T>;
      }
      if (Date.now() > deadline) throw new Error(`${this.uid}: no ${type}`);
      await new Promise<void>((resolve) => {
        this.wake = resolve;
        setTimeout(resolve, 50);
      });
    }
  }

  send(msg: object) {
    this.ws.send(JSON.stringify(msg));
  }
}

const wsUrl = (code: string, token: string) =>
  `http://x/rooms/${code}/ws?token=${encodeURIComponent(token)}`;

async function connect(
  code: string,
  uid: string,
  token = emulatorToken(uid),
  headers: Record<string, string> = {},
) {
  const res = await exports.default.fetch(wsUrl(code, token), {
    headers: { Upgrade: "websocket", ...headers },
  });
  expect(res.status).toBe(101);
  return new Client(uid, res.webSocket!);
}

async function createRoom(uid = "host") {
  const res = await exports.default.fetch("http://x/rooms", {
    method: "POST",
    headers: authHeader(uid),
  });
  expect(res.status).toBe(200);
  return ((await res.json()) as { code: string }).code;
}

const stubOf = (code: string) => getServerByName(env.ROOM, code);
const roomOf = async (code: string) =>
  runInDurableObject(await stubOf(code), (o: RoomDO) => o.room);

/** Polls the room's stored state until `pred` holds (socket closes arrive asynchronously). */
async function until(code: string, pred: (s: RoomState | null) => boolean) {
  for (let i = 0; i < 100; i++) {
    if (pred(await roomOf(code))) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("room never reached the expected state");
}

/** A room with every uid joined, in join order (the first is host). */
async function lobby(...uids: string[]) {
  const code = await createRoom(uids[0]);
  const clients: Client[] = [];
  for (const uid of uids) {
    const c = await connect(code, uid);
    await c.join();
    clients.push(c);
  }
  return { clients, code };
}

async function game(...uids: string[]) {
  const r = await lobby(...uids);
  r.clients[0].send({ type: "start" });
  const states = await Promise.all(r.clients.map((c) => c.next("room_state")));
  return { ...r, board: states[0].board };
}

const firstSet = (board: number[]) => setsOn(board)[0];
function nonSet(board: number[]): number[] {
  for (let i = 2; i < board.length; i++)
    if (!isSet(board[0], board[1], board[i])) return [board[0], board[1], board[i]];
  throw new Error("no non-set");
}

afterEach(() => vi.restoreAllMocks());

describe("POST /rooms", () => {
  it("requires sign-in", async () => {
    expect((await exports.default.fetch("http://x/rooms", { method: "POST" })).status).toBe(401);
  });

  it("issues unique codes from the 31-character alphabet", async () => {
    const codes = new Set<string>();
    for (let i = 0; i < 20; i++) codes.add(await createRoom());
    expect(codes.size).toBe(20);
    for (const code of codes) expect(code).toMatch(new RegExp(`^[${CODE_ALPHABET}]{4}$`));
    expect(CODE_ALPHABET).toHaveLength(31);
    expect(CODE_ALPHABET).not.toMatch(/[0O1IL]/);
  });

  it("retries on collision with an active room", async () => {
    expect(await (await stubOf("AAAA")).create()).toBe(true);
    const spy = vi.spyOn(crypto, "getRandomValues");
    spy.mockImplementationOnce((a) => (a as Uint8Array).fill(0)); // "AAAA", taken
    spy.mockImplementationOnce((a) => (a as Uint8Array).fill(1)); // "BBBB"
    expect(await createRoom()).toBe("BBBB");
    expect(await (await stubOf("AAAA")).create()).toBe(false);
  });

  it("arms the 10-minute empty-lobby alarm", async () => {
    const code = await createRoom();
    const alarm = await runInDurableObject(await stubOf(code), (_o, s) => s.storage.getAlarm());
    expect(alarm).toBeGreaterThan(Date.now() + EMPTY_LOBBY_MS - 5000);
  });
});

describe("admission", () => {
  it("closes a bad or missing token with 4401", async () => {
    const code = await createRoom();
    const bad = await connect(code, "eve", "garbage", { "x-set-uid": "host" });
    expect(await bad.closed).toBe(4401);
    const expired = await connect(code, "eve", emulatorToken("eve", { exp: 1 }));
    expect(await expired.closed).toBe(4401);
    expect([...bad.msgs, ...expired.msgs]).toEqual([]);
  });

  it("closes an unknown or malformed code with 4404", async () => {
    const never = await connect("ZZZZ", "alice");
    expect(await never.closed).toBe(4404);
    const malformed = await connect("abc", "alice");
    expect(await malformed.closed).toBe(4404);
  });

  it("closes the 11th player with 4409 but readmits a seated one", async () => {
    const uids = Array.from({ length: 10 }, (_, i) => `p${i}`);
    const { clients, code } = await lobby(...uids);
    const extra = await connect(code, "p10");
    expect(await extra.closed).toBe(4409);
    expect(extra.msgs).toEqual([]);
    const again = await connect(code, "p3");
    expect((await again.join()).seats).toHaveLength(10);
    clients.forEach((c) => c.close());
  });

  it("a socket with slow, failing verification gets no room data and 4401", async () => {
    const { clients, code, ...r } = await game("alice", "bob");
    const [alice, bob] = clients;
    const { sign } = await rsaFixture();
    const token = await sign(claims("mallory"));
    const real = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.startsWith("https://www.googleapis.com/")) return real(input, init);
      await new Promise((r) => setTimeout(r, 300));
      return new Response("unavailable", { status: 503 });
    });
    // Production verification (AUTH_EMULATOR off) against a JWKS endpoint that stalls, then fails.
    const pending = worker.fetch(
      new Request(wsUrl(code, token), { headers: { Upgrade: "websocket" } }),
      { ...env, AUTH_EMULATOR: "false" },
    );
    // Room traffic while verification is in flight.
    let board = r.board;
    for (let i = 0; i < 3; i++) {
      expect((await bob.claim(firstSet(board), i)).result).toBe("ok");
      board = (await alice.next("set_taken")).board;
    }
    const res = await pending;
    const slow = new Client("mallory", res.webSocket!);
    expect(await slow.closed).toBe(4401);
    expect(slow.msgs).toEqual([]);
    clients.forEach((c) => c.close());
  });

  it("a socket reaching the room without a verified uid is closed before any broadcast", async () => {
    const { clients, code } = await lobby("alice", "bob");
    const res = await (
      await stubOf(code)
    ).fetch(new Request(`http://x/rooms/${code}/ws`, { headers: { Upgrade: "websocket" } }));
    const raw = new Client("anon", res.webSocket!);
    clients[0].send({ on: true, type: "team_mode" });
    await clients[1].next("player_update");
    expect(await raw.closed).toBe(4401);
    expect(raw.msgs).toEqual([]);
    clients.forEach((c) => c.close());
  });
});

describe("game over the socket", () => {
  it("simultaneous claims produce one winner and the rest too_slow", async () => {
    const { board, clients } = await game("alice", "bob", "carol");
    const set = firstSet(board);
    clients.forEach((c) => c.send({ cards: set, seq: 7, type: "claim" }));
    const results = await Promise.all(clients.map((c) => c.next("claim_result")));
    expect(results.map((r) => r.result).sort()).toEqual(["ok", "too_slow", "too_slow"]);
    const taken = await Promise.all(clients.map((c) => c.next("set_taken")));
    expect(new Set(taken.map((t) => t.v)).size).toBe(1);
    clients.forEach((c) => c.close());
  });

  it("an invalid claim locks out that player and answers locked", async () => {
    const { board, clients } = await game("alice", "bob");
    const [alice, bob] = clients;
    const miss = await alice.claim(nonSet(board), 1);
    expect(miss.result).toBe("invalid");
    expect(miss.lockout_until).toBeGreaterThan(Date.now() + 2000);
    const locked = await alice.claim(firstSet(board), 2);
    expect(locked).toMatchObject({ lockout_until: miss.lockout_until, result: "locked", seq: 2 });
    expect((await bob.claim(firstSet(board), 1)).result).toBe("ok");
    clients.forEach((c) => c.close());
  });

  it("one player's invalid claim then another's valid claim leaves no v gap for a third", async () => {
    const { board, clients } = await game("alice", "bob", "carol");
    const [alice, bob, carol] = clients;
    const before = carol.lastV;
    await alice.claim(nonSet(board));
    await bob.claim(firstSet(board));
    expect((await carol.next("set_taken")).v).toBe(before + 1);
    clients.forEach((c) => c.close());
  });

  it("reconnect resumes the score", async () => {
    const { board, clients, code } = await game("alice", "bob");
    const [alice, bob] = clients;
    expect((await alice.claim(firstSet(board))).result).toBe("ok");
    alice.close();
    await until(code, (s) => s?.seats[0].connected === false);
    const back = await connect(code, "alice");
    const state = await back.join();
    expect(state).toMatchObject({ phase: "game", scores: { alice: 1, bob: 0 } });
    back.close();
    bob.close();
  });

  it("state survives hibernation between claims on the same sockets", async () => {
    const { board, clients, code } = await game("alice", "bob");
    const [alice, bob] = clients;
    expect((await alice.claim(firstSet(board), 1)).result).toBe("ok");
    const taken = await bob.next("set_taken");
    await evictDurableObject(await stubOf(code));
    expect((await alice.claim(firstSet(taken.board), 2)).result).toBe("ok");
    const after = await bob.next("set_taken");
    expect(after).toMatchObject({ scores: { alice: 2, bob: 0 }, v: taken.v + 1 });
    clients.forEach((c) => c.close());
  });

  it("state survives a restart, and players reconnect to their seats", async () => {
    const { board, clients, code } = await game("alice", "bob");
    const [alice, bob] = clients;
    await alice.claim(firstSet(board));
    const { deck_left } = await bob.next("set_taken");
    await runInDurableObject(await stubOf(code), (_o, s) => s.abort("restart")).catch(() => {});
    await Promise.all(clients.map((c) => c.closed));
    const back = [await connect(code, "alice"), await connect(code, "bob")];
    const states = await Promise.all(back.map((c) => c.join()));
    expect(states[1]).toMatchObject({ deck_left, phase: "game", scores: { alice: 1, bob: 0 } });
    back.forEach((c) => c.close());
  });

  it("after a restart, a player who never returns is marked disconnected", async () => {
    const { clients, code } = await game("gh-a", "gh-b");
    await runInDurableObject(await stubOf(code), (_o, s) => s.abort("restart")).catch(() => {});
    await Promise.all(clients.map((c) => c.closed));
    const back = await connect(code, "gh-a");
    await back.join();
    back.close();
    await until(code, (s) => s?.seats.every((x) => !x.connected) === true);
    // The 15 s alarm ends the game early, which needs gh-b's seat to read disconnected.
    expect(await runDurableObjectAlarm(await stubOf(code))).toBe(true);
    expect((await roomOf(code))?.game).toBeNull();
  });

  it("a late joiner gets score 0 and the smallest team", async () => {
    const { clients, code } = await lobby("alice", "bob", "carol");
    const [alice, bob, carol] = clients;
    alice.send({ on: true, type: "team_mode" });
    alice.send({ team: 0, type: "team_join" });
    bob.send({ team: 0, type: "team_join" });
    carol.send({ team: 1, type: "team_join" });
    await until(code, (s) => s?.teams[1]?.includes("carol") === true);
    alice.send({ type: "start" });
    await carol.next("room_state");
    const dave = await connect(code, "dave");
    const state = await dave.join();
    expect(state).toMatchObject({ phase: "game", scores: { dave: 0 } });
    // Team joins from different sockets may land in either order.
    expect(state.teams!.map((t) => [...t].sort())).toEqual([
      ["alice", "bob"],
      ["carol", "dave"],
    ]);
    [...clients, dave].forEach((c) => c.close());
  });

  it("host passes to the earliest-joined connected player", async () => {
    const { clients } = await lobby("alice", "bob", "carol");
    const [alice, bob, carol] = clients;
    alice.close();
    let update = await carol.next("player_update");
    while (update.host !== "bob") update = await carol.next("player_update");
    expect(update.seats.map((x) => x.uid)).toEqual(["bob", "carol"]);
    bob.close();
    carol.close();
  });
});

describe("alarms", () => {
  it("ends a game early 15 s after everyone disconnects, then deletes the empty lobby", async () => {
    const { clients, code } = await game("alice", "bob");
    clients.forEach((c) => c.close());
    await until(code, (s) => s?.seats.every((x) => !x.connected) === true);
    const stub = await stubOf(code);
    const alarm = await runInDurableObject(stub, (_o, s) => s.storage.getAlarm());
    expect(alarm).toBeGreaterThan(Date.now() + EMPTY_GAME_MS - 5000);
    expect(alarm).toBeLessThanOrEqual(Date.now() + EMPTY_GAME_MS);

    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const ended = await roomOf(code);
    expect(ended).toMatchObject({ game: null, seats: [] });
    const lobbyAlarm = await runInDurableObject(stub, (_o, s) => s.storage.getAlarm());
    expect(lobbyAlarm).toBeGreaterThan(Date.now() + EMPTY_LOBBY_MS - 5000);

    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await roomOf(code)).toBeNull();
    const gone = await connect(code, "alice");
    expect(await gone.closed).toBe(4404);
  });

  it("a reconnect before the alarm cancels the early end", async () => {
    const { clients, code } = await game("alice", "bob");
    clients.forEach((c) => c.close());
    await until(code, (s) => s?.seats.every((x) => !x.connected) === true);
    const back = await connect(code, "alice");
    expect((await back.join()).phase).toBe("game");
    const stub = await stubOf(code);
    expect(await runInDurableObject(stub, (_o, s) => s.storage.getAlarm())).toBeNull();
    back.close();
  });
});

const addUsers = (...uids: string[]) =>
  env.DB.batch(
    uids.map((u) =>
      env.DB.prepare("INSERT INTO users (uid, username, created_at) VALUES (?, ?, 0)").bind(u, u),
    ),
  );
const rows = async (sql: string, ...binds: unknown[]) =>
  (
    await env.DB.prepare(sql)
      .bind(...binds)
      .all<Record<string, unknown>>()
  ).results;

/** Takes every set until the deck runs out, `pick(i)` choosing the claimer of the i-th set. */
async function playOut(
  clients: Client[],
  board: number[],
  pick: (i: number) => Client = () => clients[0],
) {
  for (let i = 0; setsOn(board).length > 0; i++) {
    const c = pick(i);
    expect((await c.claim(firstSet(board), 100 + i)).result).toBe("ok");
    // Everyone reads each broadcast, so whoever claims next holds the current board.
    board = (await Promise.all(clients.map((x) => x.next("set_taken"))))[0].board;
  }
  return Promise.all(clients.map((c) => c.next("game_over")));
}

describe("game end", () => {
  it("sends the last claim and take before the ratings write, then game_over and the lobby", async () => {
    await addUsers("held-a", "held-b");
    const { board: firstBoard, clients, code } = await game("held-a", "held-b");
    const stub = await stubOf(code);
    let released = false;
    let writing = false;
    await runInDurableObject(stub, (o: RoomDO) => {
      const flush = o["flush"];
      o["flush"] = async () => {
        writing = true;
        try {
          // Each timer belongs to the write's request context.
          while (!released) await new Promise((resolve) => setTimeout(resolve, 10));
          return await flush.call(o);
        } finally {
          o["flush"] = flush;
        }
      };
    });
    let board = firstBoard;
    let lastTakeV = 0;
    try {
      for (let seq = 1; setsOn(board).length > 0; seq++) {
        const previousV = clients[0].lastV;
        expect((await clients[0].claim(firstSet(board), seq)).result).toBe("ok");
        const takes = await Promise.all(clients.map((c) => c.next("set_taken")));
        for (const take of takes) expect(take.v).toBe(previousV + 1);
        board = takes[0].board;
        lastTakeV = takes[0].v;
      }
      await vi.waitFor(() => expect(writing).toBe(true));
      for (const client of clients) {
        expect(client.msgs.some((m) => m.type === "game_over")).toBe(false);
        expect(client.lastV).toBe(lastTakeV);
      }
      expect(clients[0].msgs.slice(-2).map((m) => m.type)).toEqual(["claim_result", "set_taken"]);
      expect(await rows("SELECT id FROM matches WHERE room_code = ?", code)).toEqual([]);
      released = true;
      for (const client of clients) {
        const over = await client.next("game_over");
        expect(over.v).toBe(lastTakeV + 1);
        expect(over.ratings!["held-a"].after).toBeGreaterThan(over.ratings!["held-a"].before);
        expect(await client.next("room_state")).toMatchObject({
          phase: "lobby",
          v: over.v + 1,
        });
        expect(client.msgs.slice(-2).map((m) => m.type)).toEqual(["game_over", "room_state"]);
        const lastTakes = client.msgs.filter((m) => m.type === "set_taken" && m.v === lastTakeV);
        expect(lastTakes).toHaveLength(1);
      }
    } finally {
      released = true;
      clients.forEach((c) => c.close());
    }
  });

  it("writes the match and the OpenSkill update, then returns to the lobby", async () => {
    await addUsers("os-a", "os-b");
    const { board, clients, code } = await game("os-a", "os-b");
    const [over] = await playOut(clients, board);
    const lobbyState = await clients[1].next("room_state");
    expect(lobbyState).toMatchObject({ phase: "lobby", v: over.v + 1 });
    expect(over.breakdown.players.map((p) => p.rank)).toEqual([1, 2]);
    const { after, before } = over.ratings!["os-a"];
    expect(before).toBe(0);
    expect(after).toBeGreaterThan(before);
    expect(over.ratings!["os-b"].after).toBeLessThan(after);

    const [match] = await rows("SELECT * FROM matches WHERE room_code = ?", code);
    expect(match).toMatchObject({ ended_early: 0, team_mode: 0 });
    const players = await rows(
      "SELECT * FROM match_players WHERE match_id = ? ORDER BY rank",
      match.id,
    );
    expect(players).toMatchObject([
      { local_date: "2026-11-23", rank: 1, rating_before: 0, uid: "os-a" },
      { rank: 2, uid: "os-b" },
    ]);
    expect(players[0].sets).toBe(over.breakdown.players[0].sets);
    expect(Math.round(players[0].rating_after as number)).toBe(after);
    const ratings = await rows("SELECT * FROM ratings WHERE uid IN ('os-a', 'os-b') ORDER BY uid");
    expect(ratings).toMatchObject([{ games: 1 }, { games: 1 }]);
    expect(ratings[0].mu).toBeGreaterThan(25);
    expect(ratings[1].mu).toBeLessThan(25);
    expect(await rows("SELECT * FROM type_stats WHERE uid = 'os-a'")).not.toEqual([]);
    clients.forEach((c) => c.close());
  });

  it("rematch keeps teams", async () => {
    const { clients, code } = await lobby("rm-a", "rm-b", "rm-c");
    const [a, b, c] = clients;
    a.send({ on: true, type: "team_mode" });
    a.send({ team: 0, type: "team_join" });
    b.send({ team: 1, type: "team_join" });
    c.send({ team: 0, type: "team_join" });
    await until(code, (s) => s?.teams.flat().length === 3);
    const teams = (await roomOf(code))!.teams;
    a.send({ type: "start" });
    const [{ board }] = await Promise.all(clients.map((x) => x.next("room_state")));
    const [over] = await playOut(clients, board, (i) => clients[i % 3]);
    expect(over.breakdown.teams).toHaveLength(2);
    const lobbies = await Promise.all(clients.map((x) => x.next("room_state")));
    expect(lobbies[0]).toMatchObject({ phase: "lobby", teams });
    a.send({ type: "rematch" });
    expect(await c.next("room_state")).toMatchObject({
      phase: "game",
      scores: { "rm-c": 0 },
      teams,
    });
    clients.forEach((x) => x.close());
  });

  it("rates teams as teams", async () => {
    await addUsers("tr-a", "tr-b", "tr-c");
    const { clients, code } = await lobby("tr-a", "tr-b", "tr-c");
    const [a, b, c] = clients;
    a.send({ on: true, type: "team_mode" });
    a.send({ team: 0, type: "team_join" });
    b.send({ team: 1, type: "team_join" });
    c.send({ team: 0, type: "team_join" });
    await until(code, (s) => s?.teams.flat().length === 3);
    a.send({ type: "start" });
    const [{ board }] = await Promise.all(clients.map((x) => x.next("room_state")));
    // tr-c takes every set, so team 0 (tr-a with tr-c) wins.
    const [over] = await playOut(clients, board, () => c);
    // Teammates move together; the loser's ordinal can still rise as sigma shrinks, so mu shows it.
    expect(over.ratings!["tr-a"]).toEqual(over.ratings!["tr-c"]);
    expect(over.ratings!["tr-b"].after).toBeLessThan(over.ratings!["tr-a"].after);
    const [match] = await rows("SELECT * FROM matches WHERE room_code = ?", code);
    expect(match.team_mode).toBe(1);
    const players = await rows(
      "SELECT uid, team_id, rank FROM match_players WHERE match_id = ? ORDER BY uid",
      match.id,
    );
    expect(players).toMatchObject([
      { rank: 1, uid: "tr-a" },
      { rank: 2, uid: "tr-b" },
      { rank: 1, uid: "tr-c" },
    ]);
    expect(players[0].team_id).toBe(players[2].team_id);
    expect(players[1].team_id).not.toBe(players[0].team_id);
    const mus = await rows("SELECT mu FROM ratings WHERE uid LIKE 'tr-%' ORDER BY uid");
    expect(mus.map((r) => (r.mu as number) > 25)).toEqual([true, false, true]);
    clients.forEach((x) => x.close());
  });

  it("deleting an account after a match removes its uid from the stored timeline", async () => {
    await addUsers("tl-a", "tl-b");
    const { board, clients, code } = await game("tl-a", "tl-b");
    await playOut(clients, board);
    const res = await exports.default.fetch("http://x/me", {
      headers: authHeader("tl-a"),
      method: "DELETE",
    });
    expect(res.status).toBe(200);
    const [match] = await rows("SELECT events_json FROM matches WHERE room_code = ?", code);
    const timeline = JSON.parse(match.events_json as string) as { by: string | null }[];
    expect(timeline.length).toBeGreaterThan(0);
    expect(timeline.every((t) => t.by === null)).toBe(true);
    clients.forEach((x) => x.close());
  });

  it("a failed D1 write keeps the game and retries it, even after the room is deleted", async () => {
    await addUsers("rt-a", "rt-b");
    const { board, clients, code } = await game("rt-a", "rt-b");
    await env.DB.exec(
      `CREATE TRIGGER fail_${code} BEFORE INSERT ON matches WHEN NEW.room_code = '${code}' BEGIN SELECT RAISE(ABORT, 'injected'); END`,
    );
    const [over] = await playOut(clients, board);
    expect(over.ratings).toBeNull();
    const stub = await stubOf(code);
    const pending = () =>
      runInDurableObject(stub, (_o, s) => s.storage.kv.get<unknown[]>("pending"));
    expect(await pending()).toHaveLength(1);

    // The empty lobby is deleted on schedule; the unwritten game stays and retries.
    clients.forEach((c) => c.close());
    await until(code, (s) => s?.seats.every((x) => !x.connected) === true);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await roomOf(code)).toBeNull();
    expect(await pending()).toHaveLength(1);
    expect(await runInDurableObject(stub, (_o, s) => s.storage.getAlarm())).not.toBeNull();

    await env.DB.exec(`DROP TRIGGER fail_${code}`);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await rows("SELECT id FROM matches WHERE room_code = ?", code)).toHaveLength(1);
    expect(await rows("SELECT games FROM ratings WHERE uid IN ('rt-a', 'rt-b')")).toEqual([
      { games: 1 },
      { games: 1 },
    ]);
    expect(await pending()).toBeUndefined();
    expect(await runInDurableObject(stub, (_o, s) => s.storage.getAlarm())).toBeNull();
  });

  /** A two-player game the first uid won, started at 1000. */
  const gameEnd = (...uids: [string, string]): GameEnd => {
    const takes = emptyTypeStats();
    takes[1].takes = 1;
    return {
      breakdown: {
        early: false,
        players: uids.map((uid, i) => ({
          misses: 0,
          missedTypes: [],
          rank: i + 1,
          sets: 1 - i,
          team: null,
          uid,
          username: uid,
        })),
        teams: null,
        timeline: [],
      },
      endedAt: 2000,
      localDates: Object.fromEntries(uids.map((u) => [u, "2026-11-23"])),
      seed: "s",
      startedAt: 1000,
      stats: Object.fromEntries(uids.map((u) => [u, takes])),
    };
  };

  it("two rooms rating the same players at once both count", async () => {
    await addUsers("cr-a", "cr-b");
    const end = gameEnd("cr-a", "cr-b");
    // Both read the starting ratings before either writes.
    await Promise.all(["CRAA", "CRBB"].map((c) => recordGame(c, end, crypto.randomUUID(), env)));
    const [[twice]] = rate(rate([[rating()], [rating()]], { rank: [1, 2] }), { rank: [1, 2] });
    const [a] = await rows("SELECT mu, games FROM ratings WHERE uid = 'cr-a'");
    expect(a).toEqual({ games: 2, mu: twice.mu });
  });

  it("each player's counters go under their own local date", async () => {
    await addUsers("ld-a", "ld-b");
    const localDates = { "ld-a": "2026-11-23", "ld-b": "2026-11-24" };
    await recordGame("LDAA", { ...gameEnd("ld-a", "ld-b"), localDates }, "ld-match", env);
    const where = "WHERE uid IN ('ld-a', 'ld-b') ORDER BY uid";
    expect(await rows(`SELECT uid, local_date FROM type_stats_daily ${where}`)).toEqual(
      Object.entries(localDates).map(([uid, local_date]) => ({ local_date, uid })),
    );
    // The same counts as the totals.
    const counters = "uid, type_mask, opportunities, takes, total_ms";
    expect(await rows(`SELECT ${counters} FROM type_stats_daily ${where}`)).toEqual(
      await rows(`SELECT ${counters} FROM type_stats ${where}`),
    );
  });

  it("a game stored after a player reset their stats writes none of theirs, and the other's as usual", async () => {
    await addUsers("lr-a", "lr-b");
    const end = gameEnd("lr-a", "lr-b");
    // The reset lands after the ratings were read, while the batch runs.
    await env.DB.exec(
      "CREATE TRIGGER late_reset BEFORE INSERT ON matches BEGIN INSERT INTO stats_resets VALUES ('lr-a', 1000); END",
    );
    const ratings = await recordGame("LRAA", end, "lr-match", env);
    expect(Object.keys(ratings!)).toEqual(["lr-b"]);
    await env.DB.exec("DROP TRIGGER late_reset");
    for (const table of ["ratings", "type_stats", "type_stats_daily"])
      expect(
        (await rows(`SELECT uid FROM ${table} WHERE uid IN ('lr-a', 'lr-b')`)).map((r) => r.uid),
        table,
      ).toEqual(["lr-b"]);
    expect(await rows("SELECT uid FROM match_players WHERE match_id = 'lr-match'")).toHaveLength(2);
    // The next game counts again.
    await recordGame("LRAA", { ...end, startedAt: 1001 }, "lr-match2", env);
    expect(await rows("SELECT uid FROM ratings WHERE uid = 'lr-a'")).toHaveLength(1);
    expect(await rows("SELECT uid FROM type_stats WHERE uid = 'lr-a'")).toHaveLength(1);
  });

  it("a rating reset and rated again between the read and the write is not overwritten", async () => {
    await addUsers("aba-a", "aba-b");
    await recordGame("ABAA", gameEnd("aba-a", "aba-b"), "aba-1", env);
    // After recordGame read games = 1: a reset and another room's game left games = 1 again.
    await env.DB.exec(
      "CREATE TRIGGER aba BEFORE INSERT ON matches WHEN NEW.id = 'aba-2' AND (SELECT mu FROM ratings WHERE uid = 'aba-a') != 1 BEGIN UPDATE ratings SET mu = 1 WHERE uid = 'aba-a'; END",
    );
    // The change commits on its own, so the retry reads it.
    const games = gameEnd("aba-a", "aba-b");
    await expect(recordGame("ABAA", games, "aba-2", env)).rejects.toThrow("NOT NULL");
    await env.DB.exec("DROP TRIGGER aba");
  });

  it("a reset followed by a different tie cannot overwrite a changed sigma", async () => {
    await addUsers("tie-a", "tie-b");
    const end = gameEnd("tie-a", "tie-b");
    end.breakdown.players.forEach((p) => Object.assign(p, { rank: 1, sets: 1 }));
    await recordGame("TIEA", end, "tie-1", env);
    const [[two]] = rate([[rating()], [rating()]], { rank: [1, 1] });
    const [[three]] = rate([[rating()], [rating()], [rating()]], { rank: [1, 1, 1] });
    expect(two.mu).toBe(three.mu);
    expect(two.sigma).not.toBe(three.sigma);
    expect(await rows("SELECT games, mu, sigma FROM ratings WHERE uid = 'tie-a'")).toEqual([
      { games: 1, mu: two.mu, sigma: two.sigma },
    ]);

    // A reset and a three-player tie leave games and mu equal, but change sigma.
    await env.DB.exec(
      `CREATE TRIGGER tie_reset BEFORE INSERT ON matches WHEN NEW.id = 'tie-2' BEGIN UPDATE ratings SET sigma = ${three.sigma} WHERE uid = 'tie-a'; END`,
    );
    try {
      await expect(recordGame("TIEA", end, "tie-2", env)).rejects.toThrow("NOT NULL");
      expect(await rows("SELECT id FROM matches WHERE id = 'tie-2'")).toEqual([]);
    } finally {
      await env.DB.exec("DROP TRIGGER tie_reset");
    }
  });

  it("an account deleted while the game-end write is in flight gets none of its rows back", async () => {
    await addUsers("race-a", "race-b");
    const { board, clients, code } = await game("race-a", "race-b");
    // The deletion commits after recordGame read the users table but before its write.
    await env.DB.exec(
      `CREATE TRIGGER race_${code} BEFORE INSERT ON matches WHEN NEW.room_code = '${code}' BEGIN DELETE FROM users WHERE uid = 'race-a'; END`,
    );
    await playOut(clients, board);
    await env.DB.exec(`DROP TRIGGER race_${code}`);
    const [match] = await rows("SELECT * FROM matches WHERE room_code = ?", code);
    const timeline = JSON.parse(match.events_json as string) as { by: string | null }[];
    expect(timeline.length).toBeGreaterThan(0);
    expect(timeline.every((t) => t.by === null)).toBe(true);
    const players = await rows(
      "SELECT uid, rating_before, rating_after FROM match_players WHERE match_id = ? ORDER BY rank",
      match.id,
    );
    expect(players).toMatchObject([
      { rating_after: null, rating_before: null, uid: null },
      { uid: "race-b" },
    ]);
    expect(players[1].rating_after).not.toBeNull();
    expect(await rows("SELECT * FROM ratings WHERE uid = 'race-a'")).toEqual([]);
    expect(await rows("SELECT * FROM type_stats WHERE uid = 'race-a'")).toEqual([]);
    expect(await rows("SELECT * FROM type_stats_daily WHERE uid = 'race-a'")).toEqual([]);
    expect(await rows("SELECT * FROM ratings WHERE uid = 'race-b'")).toHaveLength(1);
    clients.forEach((c) => c.close());
  });

  for (const early of [false, true]) {
    it(`a deleted account gets no rating or type stats (${early ? "early" : "normal"} end)`, async () => {
      const [a, b, gone] = ["a", "b", "gone"].map((x) => `del-${early}-${x}`);
      await addUsers(a, b, gone);
      const { board, clients, code } = await game(a, b, gone);
      // The client leaves the room before deleting the account (req 30).
      clients[2].close();
      await until(code, (s) => s?.seats[2].connected === false);
      const res = await exports.default.fetch("http://x/me", {
        headers: authHeader(gone),
        method: "DELETE",
      });
      expect(res.status).toBe(200);
      if (early) {
        clients.slice(0, 2).forEach((c) => c.close());
        await until(code, (s) => s?.seats.every((x) => !x.connected) === true);
        expect(await runDurableObjectAlarm(await stubOf(code))).toBe(true);
      } else {
        const overs = await playOut(clients.slice(0, 2), board, (i) => clients[i % 2]);
        expect(Object.keys(overs[0].ratings!).sort()).toEqual([a, b].sort());
      }
      const [match] = await rows("SELECT * FROM matches WHERE room_code = ?", code);
      expect(match.ended_early).toBe(early ? 1 : 0);
      const players = await rows("SELECT * FROM match_players WHERE match_id = ?", match.id);
      expect(players.map((p) => p.uid).sort()).toEqual([a, b, null].sort());
      const anon = players.find((p) => p.uid === null)!;
      expect(anon).toMatchObject({ rating_after: null, rating_before: null });
      for (const p of players) expect(p.rating_after === null).toBe(early || p.uid === null);
      expect(await rows("SELECT * FROM ratings WHERE uid = ?", gone)).toEqual([]);
      expect(await rows("SELECT * FROM type_stats WHERE uid = ?", gone)).toEqual([]);
      expect(await rows("SELECT * FROM type_stats_daily WHERE uid = ?", gone)).toEqual([]);
      expect(await rows("SELECT uid FROM ratings WHERE uid IN (?, ?)", a, b)).toHaveLength(
        early ? 0 : 2,
      );
      expect(await rows("SELECT * FROM type_stats WHERE uid = ?", a)).not.toEqual([]);
      clients.forEach((c) => c.close());
    });
  }

  it("a game started before an account was deleted stays out of the account made again", async () => {
    const [a, b, back] = ["a", "b", "back"].map((x) => `redo-${x}`);
    await addUsers(a, b, back);
    const { board, clients, code } = await game(a, b, back);
    expect((await clients[2].claim(firstSet(board), 50)).result).toBe("ok");
    const [{ board: next }] = await Promise.all(clients.map((c) => c.next("set_taken")));
    clients[2].close();
    await until(code, (s) => s?.seats[2].connected === false);
    const res = await exports.default.fetch("http://x/me", {
      headers: authHeader(back),
      method: "DELETE",
    });
    expect(res.status).toBe(200);
    // The same Firebase user signs in again and picks a username before the game ends.
    await addUsers(back);
    const overs = await playOut(clients.slice(0, 2), next, (i) => clients[i % 2]);
    expect(Object.keys(overs[0].ratings!).sort()).toEqual([a, b].sort());
    const [match] = await rows("SELECT * FROM matches WHERE room_code = ?", code);
    expect(match.events_json).not.toContain(back);
    const players = await rows("SELECT uid FROM match_players WHERE match_id = ?", match.id);
    expect(players.map((p) => p.uid).sort()).toEqual([a, b, null].sort());
    expect(await rows("SELECT * FROM ratings WHERE uid = ?", back)).toEqual([]);
    expect(await rows("SELECT * FROM type_stats WHERE uid = ?", back)).toEqual([]);
    expect(await rows("SELECT * FROM type_stats_daily WHERE uid = ?", back)).toEqual([]);
    clients.forEach((c) => c.close());
  });
});
