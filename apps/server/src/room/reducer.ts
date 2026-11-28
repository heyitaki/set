import {
  addBoardOpportunities,
  addTake,
  type DealState,
  emptyTypeStats,
  isOver,
  isSet,
  LOCKOUT_MS,
  newSeed,
  setMask,
  startDeal,
  takeSet,
  type TypeStats,
} from "@set/core";

/**
 * Pure room logic (spec Behavior notes): state and one input in, new state and
 * outgoing messages out. RoomDO persists `state` whenever it is a new object,
 * the tests drive it directly, and the bench times its claim path (req 24).
 */

export const MAX_PLAYERS = 10;
/** Bounds `team_add`; more teams than players is never useful. */
export const MAX_TEAMS = MAX_PLAYERS;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface Seat {
  connected: boolean;
  /** The `localDate` from this player's latest `join` (written to `match_players`). */
  localDate: string;
  uid: string;
  username: string;
}

export interface Take {
  by: string;
  cards: number[];
  /** Ms since game start. */
  t: number;
}

export interface Game {
  /** Uids already credited with the current board interval's opportunities (req 32). */
  credited: string[];
  deal: DealState;
  /** Ms since start of the last board change; a take's ms counts from it. */
  intervalStart: number;
  /** Epoch ms each player's lockout ends (req 12), compared at claim time. */
  lockouts: Record<string, number>;
  misses: Record<string, number>;
  scores: Record<string, number>;
  startedAt: number;
  stats: Record<string, TypeStats>;
  takes: Take[];
}

export interface RoomState {
  game: Game | null;
  /** Null only while nobody is connected. */
  host: string | null;
  /** Join order; in the lobby only connected players hold seats (req 21). */
  seats: Seat[];
  teamMode: boolean;
  /** Member uids per team. Kept across games so Rematch reuses them (req 22). */
  teams: string[][];
  v: number;
}

export type RoomInput =
  | { kind: "disconnect"; uid: string }
  /** The 15 s all-disconnected alarm (req 21). */
  | { kind: "end_early" }
  | { kind: "message"; msg: unknown; uid: string; username: string };

export interface Ctx {
  now: number;
  /** Seed for a new game; defaults to a crypto-random full-deck seed. */
  seed?: () => string;
}

export interface BreakdownPlayer {
  misses: number;
  /** Types with an opportunity for this player and zero takes by them (req 22). */
  missedTypes: number[];
  /** Competition ranking (1 1 3); in team mode, the team's rank. */
  rank: number;
  sets: number;
  team: number | null;
  uid: string;
  username: string;
}

export interface Breakdown {
  early: boolean;
  players: BreakdownPlayer[];
  teams: { rank: number; score: number; team: number }[] | null;
  timeline: Take[];
}

/** Everything the game-end write needs; RoomDO rates and stores it (`record.ts`). */
export interface GameEnd {
  breakdown: Breakdown;
  endedAt: number;
  localDates: Record<string, string>;
  seed: string;
  startedAt: number;
  stats: Record<string, TypeStats>;
}

type PublicSeat = Pick<Seat, "connected" | "uid" | "username">;

export type ServerMsg =
  | {
      board: number[];
      by: string;
      cards: number[];
      deck_left: number;
      scores: Record<string, number>;
      type: "set_taken";
      v: number;
    }
  | {
      lockout_until?: number;
      result: "invalid" | "locked" | "ok" | "too_slow";
      seq: number;
      type: "claim_result";
    }
  | {
      breakdown: Breakdown;
      /** Filled by RoomDO after rating (req 23); null for an early end. */
      ratings: Record<string, { after: number; before: number }> | null;
      type: "game_over";
      v: number;
    }
  | {
      host: string | null;
      seats: PublicSeat[];
      teams: string[][] | null;
      type: "player_update";
      v: number;
    }
  | { type: "pong" }
  | {
      board: number[];
      deck_left: number;
      host: string | null;
      lockouts: Record<string, number>;
      phase: "game" | "lobby";
      scores: Record<string, number>;
      seats: PublicSeat[];
      teams: string[][] | null;
      type: "room_state";
      v: number;
    };

/** `to` null means every admitted connection; otherwise that uid's connections. */
export interface Out {
  msg: ServerMsg;
  to: string | null;
}

export interface ReduceResult {
  ended?: GameEnd;
  out: Out[];
  /** The input object itself when nothing changed. */
  state: RoomState;
}

export function emptyRoom(): RoomState {
  return { game: null, host: null, seats: [], teamMode: false, teams: [], v: 0 };
}

/** Admission check for `onConnect`: false means close with 4409 (req 21's cap). */
export function canSeat(state: RoomState, uid: string): boolean {
  return state.seats.some((s) => s.uid === uid) || state.seats.length < MAX_PLAYERS;
}

/** The snapshot a given player receives, carrying only their own lockout. */
export function roomStateFor(state: RoomState, uid: string, now: number): ServerMsg {
  const until = state.game?.lockouts[uid];
  return {
    board: state.game?.deal.board ?? [],
    deck_left: state.game?.deal.deck.length ?? 0,
    host: state.host,
    lockouts: until !== undefined && until > now ? { [uid]: until } : {},
    phase: state.game ? "game" : "lobby",
    scores: state.game?.scores ?? {},
    seats: publicSeats(state),
    teams: state.teamMode ? state.teams : null,
    type: "room_state",
    v: state.v,
  };
}

export function reduce(prev: RoomState, input: RoomInput, ctx: Ctx): ReduceResult {
  const r = new Run(structuredClone(prev), ctx);
  const changed = r.apply(input);
  return { ended: r.ended, out: r.out, state: changed ? r.s : prev };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isCardList = (x: unknown): x is number[] =>
  Array.isArray(x) &&
  x.length === 3 &&
  x.every((c) => Number.isInteger(c) && c >= 0 && c <= 80) &&
  new Set(x).size === 3;

/** Competition ranking by descending score: 5 5 3 ranks 1 1 3. */
function ranks(scores: number[]): number[] {
  return scores.map((x) => 1 + scores.filter((y) => y > x).length);
}

function publicSeats(state: RoomState): PublicSeat[] {
  return state.seats.map(({ connected, uid, username }) => ({ connected, uid, username }));
}

class Run {
  ended?: GameEnd;
  out: Out[] = [];

  constructor(
    public s: RoomState,
    private ctx: Ctx,
  ) {}

  apply(input: RoomInput): boolean {
    switch (input.kind) {
      case "disconnect":
        return this.disconnect(input.uid);
      case "end_early":
        if (!this.s.game || this.s.seats.some((x) => x.connected)) return false;
        this.endGame(true);
        return true;
      case "message":
        return this.message(input.uid, input.username, input.msg);
    }
  }

  private autoBalance(): boolean {
    const n = this.s.teams.length;
    if (n === 0) return false;
    this.s.teams = this.s.teams.map(() => []);
    this.s.seats.forEach((seat, i) => this.s.teams[i % n].push(seat.uid));
    return this.playerUpdate();
  }

  private broadcast(msg: ServerMsg & { v: number }): void {
    msg.v = ++this.s.v;
    this.out.push({ msg, to: null });
  }

  /** A room_state broadcast: one `v`, each connected player getting their own lockout. */
  private broadcastState(): void {
    this.s.v++;
    for (const seat of this.s.seats)
      if (seat.connected)
        this.out.push({ msg: roomStateFor(this.s, seat.uid, this.ctx.now), to: seat.uid });
  }

  private claim(uid: string, msg: Record<string, unknown>): boolean {
    const g = this.s.game;
    const { cards, seq } = msg;
    // A claim from a connection with no seat in the game is ignored (Edge cases).
    if ((g && !(uid in g.scores)) || !Number.isInteger(seq)) return false;
    const reply = (result: "invalid" | "locked" | "ok" | "too_slow", lockout_until?: number) =>
      this.out.push({
        msg: { lockout_until, result, seq: seq as number, type: "claim_result" },
        to: uid,
      });
    // Req 19's order: lockout, shape, on board, is a set.
    const until = g?.lockouts[uid];
    if (until !== undefined && until > this.ctx.now) {
      reply("locked", until);
      return false;
    }
    if (!isCardList(cards)) return false;
    // With no game the board is empty: a claim that raced the game's end is too slow.
    if (!g || !cards.every((c) => g.deal.board.includes(c))) {
      reply("too_slow");
      return false;
    }
    if (!isSet(cards[0], cards[1], cards[2])) {
      g.lockouts[uid] = this.ctx.now + LOCKOUT_MS;
      g.misses[uid]++;
      reply("invalid", g.lockouts[uid]);
      return true;
    }
    delete g.lockouts[uid];
    const t = this.ctx.now - g.startedAt;
    g.scores[uid]++;
    addTake(g.stats[uid], setMask(cards[0], cards[1]), t - g.intervalStart);
    g.takes.push({ by: uid, cards, t });
    g.deal = takeSet(g.deal, cards).state;
    this.newInterval(t);
    reply("ok");
    this.broadcast({
      board: g.deal.board,
      by: uid,
      cards,
      deck_left: g.deal.deck.length,
      scores: g.scores,
      type: "set_taken",
      v: 0,
    });
    if (isOver(g.deal)) this.endGame(false);
    return true;
  }

  private credit(uid: string): void {
    const g = this.s.game;
    if (!g || g.credited.includes(uid)) return;
    g.credited.push(uid);
    addBoardOpportunities(g.stats[uid], g.deal.board);
  }

  private disconnect(uid: string): boolean {
    const seat = this.s.seats.find((x) => x.uid === uid);
    if (!seat?.connected) return false;
    if (this.s.game) seat.connected = false;
    else this.dropSeats([uid]);
    return this.playerUpdate();
  }

  private dropSeats(uids: string[]): void {
    this.s.seats = this.s.seats.filter((x) => !uids.includes(x.uid));
    this.s.teams = this.s.teams.map((t) => t.filter((u) => !uids.includes(u)));
  }

  private endGame(early: boolean): void {
    const g = this.s.game!;
    const seats = this.s.seats;
    const teamOf = (uid: string) =>
      this.s.teamMode ? this.s.teams.findIndex((t) => t.includes(uid)) : -1;
    let teams: Breakdown["teams"] = null;
    let rankOf: (uid: string, i: number) => number;
    if (this.s.teamMode) {
      const scores = this.s.teams.map((t) => t.reduce((sum, u) => sum + (g.scores[u] ?? 0), 0));
      const r = ranks(scores);
      teams = scores.map((score, team) => ({ rank: r[team], score, team }));
      rankOf = (uid) => r[teamOf(uid)];
    } else {
      const r = ranks(seats.map((x) => g.scores[x.uid]));
      rankOf = (_uid, i) => r[i];
    }
    const breakdown: Breakdown = {
      early,
      players: seats.map((x, i) => ({
        misses: g.misses[x.uid],
        missedTypes: g.stats[x.uid].flatMap((st, m) =>
          m > 0 && st.opportunities > 0 && st.takes === 0 ? [m] : [],
        ),
        rank: rankOf(x.uid, i),
        sets: g.scores[x.uid],
        team: this.s.teamMode ? teamOf(x.uid) : null,
        uid: x.uid,
        username: x.username,
      })),
      teams,
      timeline: g.takes,
    };
    this.ended = {
      breakdown,
      endedAt: this.ctx.now,
      localDates: Object.fromEntries(seats.map((x) => [x.uid, x.localDate])),
      seed: g.deal.seed,
      startedAt: g.startedAt,
      stats: g.stats,
    };
    this.broadcast({ breakdown, ratings: null, type: "game_over", v: 0 });
    // Back to the lobby with the same teams, minus seats nobody holds any more.
    this.s.game = null;
    this.dropSeats(seats.filter((x) => !x.connected).map((x) => x.uid));
    this.fixHost();
    this.broadcastState();
  }

  /** Host passes to the earliest-joined connected player (req 21). */
  private fixHost(): void {
    if (this.s.seats.find((x) => x.uid === this.s.host)?.connected) return;
    this.s.host = this.s.seats.find((x) => x.connected)?.uid ?? null;
  }

  private join(uid: string, username: string, localDate: unknown): boolean {
    if (typeof localDate !== "string" || !DATE_RE.test(localDate)) return false;
    let seat = this.s.seats.find((x) => x.uid === uid);
    if (!seat) {
      if (this.s.seats.length >= MAX_PLAYERS) return false;
      seat = { connected: true, localDate, uid, username };
      this.s.seats.push(seat);
      const g = this.s.game;
      if (g) {
        g.scores[uid] = 0;
        g.misses[uid] = 0;
        g.stats[uid] = emptyTypeStats();
        // Mid-game joiners go to the smallest team, lowest index on ties (req 21).
        if (this.s.teamMode) this.smallestTeam().push(uid);
      }
    }
    seat.connected = true;
    seat.localDate = localDate;
    seat.username = username;
    this.credit(uid);
    this.playerUpdate();
    this.out.push({ msg: roomStateFor(this.s, uid, this.ctx.now), to: uid });
    return true;
  }

  private message(uid: string, username: string, msg: unknown): boolean {
    if (!isObj(msg) || typeof msg.type !== "string") return false;
    if (msg.type === "join") return this.join(uid, username, msg.localDate);
    if (msg.type === "ping") {
      this.out.push({ msg: { type: "pong" }, to: uid });
      return false;
    }
    if (!this.s.seats.find((x) => x.uid === uid)?.connected) return false;
    if (msg.type === "claim") return this.claim(uid, msg);
    // Everything below is a lobby message, ignored during a game.
    if (this.s.game) return false;
    if (msg.type === "team_join") return this.s.teamMode && this.moveTo(uid, msg.team);
    // The rest are host-only.
    if (uid !== this.s.host) return false;
    switch (msg.type) {
      case "auto_balance":
        return this.s.teamMode && this.autoBalance();
      case "rematch":
      case "start":
        return this.start();
      case "team_add":
        if (!this.s.teamMode || this.s.teams.length >= MAX_TEAMS) return false;
        this.s.teams.push([]);
        return this.playerUpdate();
      case "team_mode":
        if (typeof msg.on !== "boolean" || msg.on === this.s.teamMode) return false;
        this.s.teamMode = msg.on;
        this.s.teams = msg.on ? [[], []] : [];
        return this.playerUpdate();
      case "team_move":
        return (
          this.s.teamMode &&
          typeof msg.uid === "string" &&
          this.s.seats.some((x) => x.uid === msg.uid) &&
          this.moveTo(msg.uid, msg.team)
        );
      case "team_remove":
        if (!this.s.teamMode || !this.validTeam(msg.team)) return false;
        this.s.teams.splice(msg.team, 1);
        return this.playerUpdate();
    }
    return false;
  }

  private moveTo(uid: string, team: unknown): boolean {
    if (!this.validTeam(team) || this.s.teams[team].includes(uid)) return false;
    this.s.teams = this.s.teams.map((t) => t.filter((u) => u !== uid));
    this.s.teams[team].push(uid);
    return this.playerUpdate();
  }

  /** Starts an interval on the current board, crediting everyone connected now. */
  private newInterval(t: number): void {
    const g = this.s.game!;
    g.intervalStart = t;
    g.credited = [];
    for (const seat of this.s.seats) if (seat.connected) this.credit(seat.uid);
  }

  private playerUpdate(): true {
    this.fixHost();
    this.broadcast({
      host: this.s.host,
      seats: publicSeats(this.s),
      teams: this.s.teamMode ? this.s.teams : null,
      type: "player_update",
      v: 0,
    });
    return true;
  }

  private smallestTeam(): string[] {
    return this.s.teams.reduce((min, t) => (t.length < min.length ? t : min));
  }

  /** Start and Rematch (reqs 18, 22). */
  private start(): boolean {
    if (this.s.seats.filter((x) => x.connected).length < 2) return false;
    if (this.s.teamMode) {
      const teams = this.s.teams.filter((t) => t.length > 0);
      if (teams.length < 2) return false;
      this.s.teams = teams;
      // Players who never picked a column fill the smallest teams.
      for (const seat of this.s.seats)
        if (!teams.some((t) => t.includes(seat.uid))) this.smallestTeam().push(seat.uid);
    }
    const uids = this.s.seats.map((x) => x.uid);
    const zero = () => Object.fromEntries(uids.map((u) => [u, 0]));
    this.s.game = {
      credited: [],
      deal: startDeal((this.ctx.seed ?? (() => newSeed("full")))()).state,
      intervalStart: 0,
      lockouts: {},
      misses: zero(),
      scores: zero(),
      startedAt: this.ctx.now,
      stats: Object.fromEntries(uids.map((u) => [u, emptyTypeStats()])),
      takes: [],
    };
    this.newInterval(0);
    this.broadcastState();
    return true;
  }

  private validTeam(team: unknown): team is number {
    return (
      Number.isInteger(team) && (team as number) >= 0 && (team as number) < this.s.teams.length
    );
  }
}
