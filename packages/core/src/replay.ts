import { DECK_SIZE, isSet, setMask } from "./cards";
import { isOver, startDeal, takeSet } from "./dealing";
import { DRILL_ROUNDS, findAllBoard, isSetRounds, thirdCardRounds } from "./generators";
import { type Mode, parseSeed } from "./seeds";
import {
  addBoardOpportunities,
  addDrillAnswer,
  addFixedBoardOpportunities,
  addTake,
  emptyTypeStats,
  type TypeStats,
} from "./weakness";

/** A claim in a board mode; `t` is integer ms since the first board was shown (req 6). */
export interface BoardEvent {
  cards: number[];
  t: number;
}

/** A drill answer; `round` is 0-based, `answer` a boolean (is-it-a-set) or card id (third card). */
export interface DrillEvent {
  answer: boolean | number;
  round: number;
  t: number;
}

export interface ReplayResult {
  durationMs: number;
  /** Drills: mean response ms per round; null for board modes. */
  meanMs: number | null;
  misses: number;
  /** Full deck, find-all, daily: elapsed ms; trials: sets found; drills: correct answers. */
  score: number;
  /** Fresh sets taken in board modes; rounds answered in drills. */
  takes: number;
  typeStats: TypeStats;
}

/**
 * A rejected log still carries the type stats counted up to the rejection,
 * since req 32 counts weakness over every stored result, validated or not.
 */
export type ReplayOutcome =
  { ok: false; reason: string; typeStats: TypeStats } | { ok: true; result: ReplayResult };

/** Minimum ms between successful claims, and from the start to the first one. */
export const MIN_TAKE_GAP_MS = 400;
export const MIN_RANKED_MS_PER_SET = 1000;
export const MIN_RANKED_MS_PER_ANSWER = 300;

/** Leaderboard eligibility only; faster logs still validate and count for stats. */
export function humanPace(mode: Mode, result: ReplayResult): boolean {
  const floor =
    mode === "isset" || mode === "third" ? MIN_RANKED_MS_PER_ANSWER : MIN_RANKED_MS_PER_SET;
  return result.durationMs >= result.takes * floor;
}

/** Wrong-claim lockout (req 12). */
export const LOCKOUT_MS = 3000;
export const TRIAL_MS: Partial<Record<Mode, number>> = { trial180: 180_000, trial60: 60_000 };

class Reject extends Error {}

function reject(reason: string): never {
  throw new Reject(reason);
}

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

const isCardId = (x: unknown): x is number =>
  Number.isInteger(x) && (x as number) >= 0 && (x as number) < DECK_SIZE;

/** Shape and timing checks shared by every mode: `t` integer, non-negative, non-decreasing. */
function checkTimes(events: unknown): Record<string, unknown>[] {
  if (!Array.isArray(events)) reject("events is not an array");
  let prev = 0;
  for (const [i, e] of events.entries()) {
    if (!isObject(e)) reject(`event ${i} is not an object`);
    const t = e.t;
    if (!Number.isInteger(t) || (t as number) < 0) reject(`event ${i}: bad t`);
    if ((t as number) < prev) reject(`event ${i}: t decreases`);
    prev = t as number;
  }
  return events;
}

function checkClaim(e: Record<string, unknown>, i: number): BoardEvent {
  const cards = e.cards;
  if (
    !Array.isArray(cards) ||
    cards.length !== 3 ||
    !cards.every(isCardId) ||
    new Set(cards).size !== 3
  )
    reject(`event ${i}: cards must be 3 distinct ids 0-80`);
  return { cards, t: e.t as number };
}

/** Lockout and 400 ms rules for board modes, shared by changing and fixed boards. */
class ClaimClock {
  lastTake = 0;
  lastWrong = -Infinity;

  check(t: number, i: number, valid: boolean): void {
    if (t < this.lastWrong + LOCKOUT_MS) reject(`event ${i}: claim inside lockout`);
    if (valid && t - this.lastTake < MIN_TAKE_GAP_MS)
      reject(`event ${i}: take under ${MIN_TAKE_GAP_MS} ms`);
  }
}

/** Full deck and timed trials (reqs 4, 7, 8). */
function replayChanging(
  mode: Mode,
  seed: string,
  raw: Record<string, unknown>[],
  stats: TypeStats,
): ReplayResult {
  const trialMs = TRIAL_MS[mode];
  let { state } = startDeal(seed, trialMs !== undefined);
  addBoardOpportunities(stats, state.board);
  const clock = new ClaimClock();
  let takes = 0;
  let misses = 0;
  for (const [i, e] of raw.entries()) {
    const { cards, t } = checkClaim(e, i);
    if (trialMs !== undefined && t > trialMs) reject(`event ${i}: past the trial length`);
    if (trialMs === undefined && isOver(state)) reject(`event ${i}: after the game ended`);
    if (!cards.every((c) => state.board.includes(c))) reject(`event ${i}: card not on the board`);
    const valid = isSet(cards[0], cards[1], cards[2]);
    clock.check(t, i, valid);
    if (!valid) {
      misses++;
      clock.lastWrong = t;
      continue;
    }
    addTake(stats, setMask(cards[0], cards[1]), t - clock.lastTake);
    clock.lastTake = t;
    takes++;
    state = takeSet(state, cards).state;
    addBoardOpportunities(stats, state.board);
  }
  if (trialMs !== undefined)
    return { durationMs: trialMs, meanMs: null, misses, score: takes, takes, typeStats: stats };
  if (!isOver(state)) reject("full deck log does not reach the end");
  const durationMs = raw.length ? (raw[raw.length - 1].t as number) : 0;
  return { durationMs, meanMs: null, misses, score: durationMs, takes, typeStats: stats };
}

/** Find-all and daily: a fixed board where found sets stay (reqs 5, 9, 14). */
function replayFixed(seed: string, raw: Record<string, unknown>[], stats: TypeStats): ReplayResult {
  const { board, k } = findAllBoard(seed);
  addFixedBoardOpportunities(stats, board);
  const found = new Set<string>();
  const clock = new ClaimClock();
  let misses = 0;
  for (const [i, e] of raw.entries()) {
    const { cards, t } = checkClaim(e, i);
    if (found.size === k) reject(`event ${i}: after every set was found`);
    if (!cards.every((c) => board.includes(c))) reject(`event ${i}: card not on the board`);
    const valid = isSet(cards[0], cards[1], cards[2]);
    const key = cards
      .slice()
      .sort((a, b) => a - b)
      .join(",");
    const fresh = valid && !found.has(key);
    clock.check(t, i, fresh);
    if (!valid) {
      misses++;
      clock.lastWrong = t;
    } else if (fresh) {
      addTake(stats, setMask(cards[0], cards[1]), t - clock.lastTake);
      clock.lastTake = t;
      found.add(key);
    }
    // A re-claim of a found set is legal, not a miss, and changes nothing.
  }
  if (found.size !== k) reject(`found ${found.size} of ${k} sets`);
  const durationMs = raw[raw.length - 1].t as number;
  return {
    durationMs,
    meanMs: null,
    misses,
    score: durationMs,
    takes: found.size,
    typeStats: stats,
  };
}

/** Is-it-a-set and third-card drills (reqs 10, 11): exactly one answer per round, in order. */
function replayDrill(
  mode: Mode,
  seed: string,
  raw: Record<string, unknown>[],
  stats: TypeStats,
): ReplayResult {
  if (raw.length !== DRILL_ROUNDS) reject(`expected ${DRILL_ROUNDS} answers, got ${raw.length}`);
  const isset = mode === "isset" ? isSetRounds(seed) : null;
  const third = mode === "third" ? thirdCardRounds(seed) : null;
  let correct = 0;
  let prevT = 0;
  for (const [i, e] of raw.entries()) {
    if (e.round !== i) reject(`event ${i}: round out of order, missing, or repeated`);
    const t = e.t as number;
    const ms = t - prevT;
    prevT = t;
    let ok: boolean;
    if (isset) {
      if (typeof e.answer !== "boolean") reject(`event ${i}: answer must be a boolean`);
      const r = isset[i];
      ok = e.answer === r.isSet;
      // Per-type accuracy counts the true sets only (req 10).
      if (r.isSet) addDrillAnswer(stats, setMask(r.cards[0], r.cards[1]), ok, ms);
    } else {
      const r = third![i];
      if (!isCardId(e.answer) || !r.options.includes(e.answer))
        reject(`event ${i}: answer is not an option`);
      ok = e.answer === r.answer;
      addDrillAnswer(stats, setMask(r.shown[0], r.shown[1]), ok, ms);
    }
    if (ok) correct++;
  }
  const durationMs = prevT;
  return {
    durationMs,
    meanMs: durationMs / DRILL_ROUNDS,
    misses: DRILL_ROUNDS - correct,
    score: correct,
    takes: DRILL_ROUNDS,
    typeStats: stats,
  };
}

/**
 * Replay validator (req 6): re-derives every board from `seed` and checks
 * `events` against every rejection rule, returning the derived result or the
 * first rule broken. `events` is untrusted JSON, so its shape is checked too.
 */
export function replay(mode: string, seed: string, events: unknown): ReplayOutcome {
  const stats = emptyTypeStats();
  try {
    const parsed = parseSeed(seed);
    if (!parsed || parsed.mode !== mode) reject("seed does not match the mode");
    const raw = checkTimes(events);
    switch (parsed.mode) {
      case "full":
      case "trial60":
      case "trial180":
        return { ok: true, result: replayChanging(parsed.mode, seed, raw, stats) };
      case "findall":
      case "daily":
        return { ok: true, result: replayFixed(seed, raw, stats) };
      case "isset":
      case "third":
        return { ok: true, result: replayDrill(parsed.mode, seed, raw, stats) };
    }
  } catch (err) {
    if (err instanceof Reject) return { ok: false, reason: err.message, typeStats: stats };
    throw err;
  }
}
