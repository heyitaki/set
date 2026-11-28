import { isSet, LOCKOUT_MS, setsOn } from "@set/core";
import { describe, expect, it } from "vitest";
import {
  canSeat,
  emptyRoom,
  type Out,
  reduce,
  type ReduceResult,
  type RoomState,
  type ServerMsg,
} from "../src/room/reducer";

const SEED = "full:ABCDEFGHJKMN";
const T0 = 1_000_000;

/** Drives the reducer like RoomDO would, keeping every outgoing message. */
class Room {
  last!: ReduceResult;
  now = T0;
  sent: Out[] = [];
  state: RoomState = emptyRoom();

  get board() {
    return this.state.game!.deal.board;
  }

  claim(uid: string, cards: unknown, seq = 1) {
    return this.send(uid, { cards, seq, type: "claim" });
  }

  disconnect(uid: string) {
    return this.step({ kind: "disconnect", uid });
  }

  join(...uids: string[]) {
    for (const uid of uids) this.send(uid, { localDate: "2026-11-23", type: "join" });
    return this;
  }

  /** Distinct `v` values in send order (a room_state broadcast goes out once per player). */
  broadcastVs() {
    const out: number[] = [];
    for (const { msg } of this.sent) if ("v" in msg && !out.includes(msg.v)) out.push(msg.v);
    return out;
  }

  /** What `uid` received from the last step. */
  got(uid: string): ServerMsg[] {
    return this.last.out.filter((o) => o.to === null || o.to === uid).map((o) => o.msg);
  }

  /** Three board cards that are not a set. */
  notASet(): number[] {
    const b = this.board;
    for (let i = 0; i < b.length; i++)
      for (let j = i + 1; j < b.length; j++)
        for (let k = j + 1; k < b.length; k++)
          if (!isSet(b[i], b[j], b[k])) return [b[i], b[j], b[k]];
    throw new Error("no non-set");
  }

  send(uid: string, msg: unknown) {
    return this.step({ kind: "message", msg, uid, username: `name-${uid}` });
  }

  set(): number[] {
    return setsOn(this.board)[0];
  }

  start(host = this.state.host!) {
    return this.send(host, { type: "start" });
  }

  step(input: Parameters<typeof reduce>[1]) {
    this.last = reduce(this.state, input, { now: this.now, seed: () => SEED });
    this.state = this.last.state;
    this.sent.push(...this.last.out);
    return this.last;
  }
}

function result(r: ReduceResult) {
  const m = r.out.find((o) => o.msg.type === "claim_result")?.msg;
  return m?.type === "claim_result" ? m : undefined;
}

describe("lobby", () => {
  it("seats nobody whose local date is malformed", () => {
    const room = new Room();
    for (const localDate of [undefined, 20261123, "Nov 23", "2026-11-23T00:00"])
      room.send("a", { localDate, type: "join" });
    expect(room.state.seats).toEqual([]);
  });

  it("seats joiners in order, makes the first the host, and sends the joiner a snapshot", () => {
    const room = new Room().join("a", "b");
    expect(room.state.seats.map((s) => s.uid)).toEqual(["a", "b"]);
    expect(room.state.host).toBe("a");
    const snap = room.last.out.find((o) => o.msg.type === "room_state");
    expect(snap?.to).toBe("b");
    expect(snap?.msg).toMatchObject({ phase: "lobby", v: room.state.v });
    expect(room.last.out.find((o) => o.msg.type === "player_update")?.to).toBeNull();
  });

  it("caps connected players in the lobby at 10 and frees the seat on disconnect", () => {
    const room = new Room().join(...Array.from({ length: 10 }, (_, i) => `p${i}`));
    expect(canSeat(room.state, "p10")).toBe(false);
    expect(canSeat(room.state, "p3")).toBe(true);
    room.join("p10");
    expect(room.state.seats).toHaveLength(10);
    room.disconnect("p3");
    expect(canSeat(room.state, "p10")).toBe(true);
  });

  it("ignores host-only messages from others", () => {
    const room = new Room().join("a", "b");
    const before = room.state;
    for (const type of ["start", "rematch", "team_add", "auto_balance"]) room.send("b", { type });
    room.send("b", { on: true, type: "team_mode" });
    expect(room.state).toBe(before);
  });

  it("start needs two connected players", () => {
    const room = new Room().join("a");
    room.start();
    expect(room.state.game).toBeNull();
    room.join("b").start();
    expect(room.state.game).not.toBeNull();
    expect(room.got("b")[0]).toMatchObject({
      board: room.board,
      phase: "game",
      type: "room_state",
    });
  });

  it("team mode: join a column, host moves, add and remove teams", () => {
    const room = new Room().join("a", "b", "c");
    room.send("a", { on: true, type: "team_mode" });
    expect(room.state.teams).toEqual([[], []]);
    room.send("b", { team: 1, type: "team_join" });
    room.send("a", { team: 0, type: "team_move", uid: "c" });
    expect(room.state.teams).toEqual([["c"], ["b"]]);
    room.send("a", { type: "team_add" });
    room.send("a", { team: 2, type: "team_move", uid: "b" });
    expect(room.state.teams).toEqual([["c"], [], ["b"]]);
    room.send("a", { team: 1, type: "team_remove" });
    expect(room.state.teams).toEqual([["c"], ["b"]]);
    const before = room.state;
    room.send("a", { team: 5, type: "team_join" });
    room.send("a", { team: 0, type: "team_move", uid: "zz" });
    expect(room.state).toBe(before);
  });

  it("auto-balance deals players round-robin in join order, keeping the team count", () => {
    const room = new Room().join("a", "b", "c", "d", "e");
    room.send("a", { on: true, type: "team_mode" });
    room.send("a", { type: "team_add" });
    room.send("c", { team: 0, type: "team_join" });
    room.send("a", { type: "auto_balance" });
    expect(room.state.teams).toEqual([["a", "d"], ["b", "e"], ["c"]]);
  });

  it("team start needs two non-empty teams, drops empty ones, and places unpicked players", () => {
    const room = new Room().join("a", "b", "c");
    room.send("a", { on: true, type: "team_mode" });
    room.send("a", { type: "team_add" });
    room.send("a", { team: 0, type: "team_join" });
    room.start();
    expect(room.state.game).toBeNull();
    room.send("b", { team: 2, type: "team_join" });
    room.start();
    expect(room.state.game).not.toBeNull();
    expect(room.state.teams).toEqual([["a", "c"], ["b"]]);
  });

  it("ignores lobby messages during a game", () => {
    const room = new Room().join("a", "b");
    room.send("a", { on: true, type: "team_mode" });
    room.send("a", { type: "auto_balance" });
    room.start();
    const before = room.state;
    room.send("a", { type: "team_add" });
    room.send("a", { team: 0, type: "team_move", uid: "b" });
    room.send("b", { team: 0, type: "team_join" });
    room.send("a", { on: false, type: "team_mode" });
    room.start();
    expect(room.state).toBe(before);
  });

  it("answers ping without touching state", () => {
    const room = new Room().join("a");
    const before = room.state;
    room.send("a", { type: "ping" });
    expect(room.state).toBe(before);
    expect(room.last.out).toEqual([{ msg: { type: "pong" }, to: "a" }]);
  });
});

describe("claims", () => {
  function game() {
    const room = new Room().join("a", "b", "c");
    room.start();
    return room;
  }

  it("a valid set scores, replaces the cards, and broadcasts set_taken", () => {
    const room = new Room().join("a", "b");
    room.start();
    const cards = room.set();
    const v = room.state.v;
    const r = room.claim("a", cards, 7);
    expect(result(r)).toEqual({
      lockout_until: undefined,
      result: "ok",
      seq: 7,
      type: "claim_result",
    });
    expect(result(r)!).toBe(r.out[0].msg);
    expect(r.out[1]).toMatchObject({
      msg: { by: "a", cards, scores: { a: 1, b: 0 }, type: "set_taken", v: v + 1 },
      to: null,
    });
    expect(room.board.some((c) => cards.includes(c))).toBe(false);
  });

  it("ignores anything but 3 distinct integer ids 0-80", () => {
    const room = new Room().join("a", "b");
    room.start();
    const before = room.state;
    const [x, y] = room.set();
    for (const cards of [[50, 50, 50], [x, y], [x, y, 81], [x, y, 1.5], [x, y, -1], "abc", null])
      expect(room.claim("a", cards).out).toEqual([]);
    expect(room.send("a", { cards: room.set(), type: "claim" }).out).toEqual([]);
    expect(room.state).toBe(before);
  });

  it("a card not on the board gets too_slow for that player alone, no penalty", () => {
    const room = new Room().join("a", "b");
    room.start();
    const before = room.state;
    const off = Array.from({ length: 81 }, (_, i) => i).filter((c) => !room.board.includes(c));
    const r = room.claim("a", [room.board[0], room.board[1], off[0]]);
    expect(r.out).toEqual([
      {
        msg: { lockout_until: undefined, result: "too_slow", seq: 1, type: "claim_result" },
        to: "a",
      },
    ]);
    expect(room.state).toBe(before);
  });

  it("a wrong set locks only that player out for 3 s, compared by timestamp", () => {
    const room = game();
    const r = room.claim("a", room.notASet());
    expect(r.out).toEqual([
      {
        msg: { lockout_until: T0 + LOCKOUT_MS, result: "invalid", seq: 1, type: "claim_result" },
        to: "a",
      },
    ]);
    expect(room.state.game!.misses.a).toBe(1);
    expect(room.state.game!.scores.a).toBe(0);

    // Locked even for a valid set, and nothing changes.
    room.now = T0 + LOCKOUT_MS - 1;
    const before = room.state;
    expect(result(room.claim("a", room.set(), 2))).toMatchObject({
      lockout_until: T0 + LOCKOUT_MS,
      result: "locked",
    });
    expect(room.state).toBe(before);
    // Locked is checked before the card shape.
    expect(result(room.claim("a", [1, 1, 1], 3))?.result).toBe("locked");
    // Others are unaffected.
    expect(result(room.claim("b", room.set()))?.result).toBe("ok");

    room.now = T0 + LOCKOUT_MS;
    expect(result(room.claim("a", room.set()))?.result).toBe("ok");
  });

  it("a snapshot carries only the receiving player's own lockout", () => {
    const room = game();
    room.claim("a", room.notASet());
    room.claim("b", room.notASet());
    room.disconnect("a");
    room.join("a");
    const snap = room.last.out.find((o) => o.msg.type === "room_state")!.msg;
    expect(snap).toMatchObject({ lockouts: { a: T0 + LOCKOUT_MS } });
    room.now = T0 + LOCKOUT_MS;
    room.join("b");
    expect(room.last.out.find((o) => o.msg.type === "room_state")!.msg).toMatchObject({
      lockouts: {},
    });
  });

  it("overlapping claims in the same millisecond: first ok, second too_slow", () => {
    const room = game();
    const sets = setsOn(room.board);
    const [first] = sets;
    const overlap = sets.find((s) => s !== first && s.some((c) => first.includes(c))) ?? first;
    expect(result(room.claim("a", first))?.result).toBe("ok");
    expect(result(room.claim("b", overlap))?.result).toBe("too_slow");
    expect(result(room.claim("c", first))?.result).toBe("too_slow");
    expect(room.state.game!.scores).toEqual({ a: 1, b: 0, c: 0 });
  });

  it("an invalid claim then another player's valid claim leaves no v gap for a third", () => {
    const room = game();
    const before = room.sent.length;
    const v = room.state.v;
    room.claim("a", room.notASet());
    room.claim("b", room.set());
    const third = room.sent.slice(before).filter((o) => o.to === null || o.to === "c");
    expect(third.map((o) => o.msg.type)).toEqual(["set_taken"]);
    expect(third[0].msg).toMatchObject({ v: v + 1 });
    expect(room.state.v).toBe(v + 1);
  });

  it("ignores claims from a connection with no seat in the game", () => {
    const room = game();
    const before = room.state;
    expect(room.claim("zz", room.set()).out).toEqual([]);
    expect(room.state).toBe(before);
  });
});

describe("connections", () => {
  it("reconnecting resumes the score", () => {
    const room = new Room().join("a", "b");
    room.start();
    room.claim("b", room.set());
    room.disconnect("b");
    expect(room.state.seats[1].connected).toBe(false);
    room.join("b");
    expect(room.state.game!.scores.b).toBe(1);
    expect(room.got("b").find((m) => m.type === "room_state")).toMatchObject({
      scores: { a: 0, b: 1 },
    });
  });

  it("a mid-game joiner starts at 0 on the smallest team, lowest index on ties", () => {
    const room = new Room().join("a", "b", "c");
    room.send("a", { on: true, type: "team_mode" });
    room.send("a", { type: "team_add" });
    room.send("a", { type: "auto_balance" });
    room.send("c", { team: 0, type: "team_join" });
    room.start();
    expect(room.state.teams).toEqual([["a", "c"], ["b"]]);
    room.join("d");
    expect(room.state.game!.scores.d).toBe(0);
    expect(room.state.teams).toEqual([
      ["a", "c"],
      ["b", "d"],
    ]);
    room.join("e");
    expect(room.state.teams).toEqual([
      ["a", "c", "e"],
      ["b", "d"],
    ]);
    expect(result(room.claim("e", room.set()))?.result).toBe("ok");
  });

  it("counts seats, connected or not, against the cap during a game", () => {
    const uids = Array.from({ length: 10 }, (_, i) => `p${i}`);
    const room = new Room().join(...uids);
    room.start();
    room.disconnect("p0");
    expect(canSeat(room.state, "new")).toBe(false);
    expect(canSeat(room.state, "p0")).toBe(true);
  });

  it("host passes to the earliest-joined connected player", () => {
    const room = new Room().join("a", "b", "c");
    room.start();
    room.disconnect("a");
    expect(room.state.host).toBe("b");
    expect(room.got("c").find((m) => m.type === "player_update")).toMatchObject({ host: "b" });
    room.join("a");
    expect(room.state.host).toBe("b");
    room.disconnect("b");
    expect(room.state.host).toBe("a");
  });

  it("in the lobby a disconnect frees the seat and team slot", () => {
    const room = new Room().join("a", "b");
    room.send("a", { on: true, type: "team_mode" });
    room.send("b", { team: 1, type: "team_join" });
    room.disconnect("b");
    expect(room.state.seats.map((s) => s.uid)).toEqual(["a"]);
    expect(room.state.teams).toEqual([[], []]);
    room.disconnect("a");
    expect(room.state.host).toBeNull();
    room.join("c");
    expect(room.state.host).toBe("c");
  });

  it("the all-disconnected alarm ends the game early, only when nobody is connected", () => {
    const room = new Room().join("a", "b");
    room.start();
    room.claim("a", room.set());
    room.disconnect("a");
    expect(room.step({ kind: "end_early" }).ended).toBeUndefined();
    room.disconnect("b");
    const r = room.step({ kind: "end_early" });
    expect(r.ended?.breakdown).toMatchObject({ early: true, timeline: [{ by: "a" }] });
    expect(room.state.game).toBeNull();
    expect(room.state.seats).toEqual([]);
    expect(room.state.host).toBeNull();
  });
});

/** Plays to the end, players taking the first set in turn. */
function playOut(room: Room, order: string[]) {
  for (let i = 0; room.state.game; i++) {
    room.now += 1000;
    const r = room.claim(order[i % order.length], room.set(), i);
    if (r.ended) return r;
  }
  throw new Error("game never ended");
}

describe("game end", () => {
  it("answers too_slow to a losing claim that arrives after the game ended", () => {
    const room = new Room().join("a", "b");
    room.start();
    let last: number[] = [];
    for (let i = 0; room.state.game; i++) {
      last = room.set();
      room.claim("a", last, i);
    }
    const before = room.state;
    expect(room.claim("b", last, 99).out).toEqual([
      { msg: { result: "too_slow", seq: 99, type: "claim_result" }, to: "b" },
    ]);
    expect(room.state).toBe(before);
  });

  it("ends when the deck is empty and no set remains: game_over, then the lobby snapshot", () => {
    const room = new Room().join("a", "b", "c");
    room.start();
    room.claim("c", room.notASet());
    room.now += LOCKOUT_MS;
    const r = playOut(room, ["a", "a", "b"]);
    const end = r.ended!;
    const sets = end.breakdown.timeline.length;
    expect(sets).toBeGreaterThanOrEqual(23);
    expect(end.breakdown.timeline.every((t) => isSet(t.cards[0], t.cards[1], t.cards[2]))).toBe(
      true,
    );
    expect(end).toMatchObject({ endedAt: room.now, seed: SEED, startedAt: T0 });
    expect(end.localDates).toEqual({ a: "2026-11-23", b: "2026-11-23", c: "2026-11-23" });

    const p = Object.fromEntries(end.breakdown.players.map((x) => [x.uid, x]));
    expect(p.a.sets + p.b.sets).toBe(sets);
    expect([p.a.rank, p.b.rank, p.c.rank]).toEqual([1, 2, 3]);
    expect(p.c).toMatchObject({ misses: 1, sets: 0, team: null });
    // c took nothing, so every type it saw counts as missed.
    expect(p.c.missedTypes.length).toBeGreaterThan(0);
    for (const m of p.c.missedTypes) expect(end.stats.c[m].opportunities).toBeGreaterThan(0);
    for (const m of p.a.missedTypes) expect(end.stats.a[m].takes).toBe(0);

    const msgs = r.out.filter((o) => o.to === null || o.to === "b").map((o) => o.msg);
    expect(msgs.map((m) => m.type)).toEqual([
      "claim_result",
      "set_taken",
      "game_over",
      "room_state",
    ]);
    const [, taken, over, lobby] = msgs as [
      ServerMsg,
      ServerMsg & { v: number },
      ServerMsg & { v: number },
      ServerMsg & { v: number },
    ];
    expect([over.v, lobby.v]).toEqual([taken.v + 1, taken.v + 2]);
    expect(lobby).toMatchObject({ phase: "lobby", board: [] });
    expect(over).toMatchObject({ ratings: null });
  });

  it("free-for-all ties share a rank", () => {
    const dry = new Room().join("a", "b");
    dry.start();
    const total = playOut(dry, ["a"]).ended!.breakdown.timeline.length;
    // a and b alternate; an odd last set goes to c, who stays below them.
    const order = Array.from({ length: total }, (_, i) =>
      i >= total - (total % 2) ? "c" : "ab"[i % 2],
    );
    const room = new Room().join("a", "b", "c");
    room.start();
    const end = playOut(room, order).ended!;
    expect(end.breakdown.players.map((x) => x.sets)).toEqual([total >> 1, total >> 1, total % 2]);
    expect(end.breakdown.players.map((x) => x.rank)).toEqual([1, 1, 3]);
  });

  it("team mode sums members' sets, ranks teams, keeps teams for the rematch, and drops departed seats", () => {
    const room = new Room().join("a", "b", "c", "d");
    room.send("a", { on: true, type: "team_mode" });
    room.send("a", { type: "auto_balance" });
    room.start();
    room.claim("d", room.set());
    room.disconnect("d");
    const end = playOut(room, ["a", "c", "b"]).ended!;
    const scores = end.breakdown.teams!.map((t) => t.score);
    const p = Object.fromEntries(end.breakdown.players.map((x) => [x.uid, x]));
    expect(scores).toEqual([p.a.sets + p.c.sets, p.b.sets + p.d.sets]);
    expect(p.d).toMatchObject({ sets: 1, team: 1 });
    expect(p.a.rank).toBe(end.breakdown.teams![0].rank);
    expect(p.d.rank).toBe(end.breakdown.teams![1].rank);

    expect(room.state.teams).toEqual([["a", "c"], ["b"]]);
    expect(room.state.seats.map((s) => s.uid)).toEqual(["a", "b", "c"]);
    room.send("a", { type: "rematch" });
    expect(room.state.game?.scores).toEqual({ a: 0, b: 0, c: 0 });
    expect(room.state.teams).toEqual([["a", "c"], ["b"]]);
  });

  it("v rises by exactly 1 per broadcast across a whole game", () => {
    const room = new Room().join("a", "b");
    room.claim("a", [1, 2, 3]);
    room.start();
    room.claim("b", room.notASet());
    room.now += LOCKOUT_MS;
    playOut(room, ["a", "b"]);
    const vs = room.broadcastVs();
    expect(vs).toEqual(Array.from({ length: vs.length }, (_, i) => i + 1));
    expect(room.state.v).toBe(vs.length);
  });

  it("only connected intervals count as opportunities", () => {
    const room = new Room().join("a", "b");
    room.start();
    room.disconnect("b");
    for (let i = 0; i < 3; i++) {
      room.now += 1000;
      room.claim("a", room.set());
    }
    const opp = (uid: string) =>
      room.state.game!.stats[uid].reduce((n, s) => n + s.opportunities, 0);
    expect(opp("b")).toBeLessThan(opp("a"));
    const before = opp("b");
    room.join("b");
    expect(opp("b")).toBeGreaterThan(before);
  });
});
