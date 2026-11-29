import {
  type BoardEvent,
  type DealState,
  findAllBoard,
  isOver,
  isSet,
  LOCKOUT_MS,
  MIN_TAKE_GAP_MS,
  randomCode,
  startDeal,
  takeSet,
  TRIAL_MS,
} from "@set/core";
import { startTransition, useEffect, useReducer, useRef, useState } from "react";
import { activeNow, rankedClock, usePausedMs } from "../clock";
import { type LocalResult, localDate } from "../db";
import { feedback } from "../feedback";
import type { BoardMode } from "../modes";

interface Game {
  deal: DealState;
  events: BoardEvent[];
  id: string;
  /** Find-all and daily: the sets found so far, in the order found. */
  found: number[][];
  /** Find-all and daily: the number of sets on the fixed board (req 5). */
  k: number;
  lastTake: { cards: number[]; n: number } | null;
  lastMiss: { cards: number[]; n: number } | null;
  /** Elapsed ms of the last new take, 0 before the first. */
  lastTakeT: number;
  /** Elapsed ms at which the current lockout ends (req 12). */
  lockoutT: number;
  /** Fixed performance deadline for a ranked game's overlay. */
  lockoutUntil: number | undefined;
  misses: number;
  /** Set by a re-claim of a found set (req 9). */
  notice: string | null;
  now: () => number;
  over: boolean;
  selected: number[];
  startedAt: number;
  /** The game's clock when the first board was shown; event `t` counts from here. */
  t0: number;
  takes: number;
}

const sameSet = (a: number[], b: number[]) => a.every((c) => b.includes(c));

function newGame(
  mode: BoardMode,
  seed: string,
  trialMs: number | undefined,
  id: string | undefined,
  ranked: boolean,
): Game {
  const now = ranked ? rankedClock() : activeNow;
  const fixed = mode === "findall" || mode === "daily" ? findAllBoard(seed) : null;
  return {
    // A fixed board never deals, so its deck stays empty.
    deal: fixed
      ? { board: fixed.board, deck: [], endless: false, refills: 0, seed }
      : startDeal(seed, trialMs !== undefined).state,
    events: [],
    id: id ?? randomCode(16),
    found: [],
    k: fixed?.k ?? 0,
    lastTake: null,
    lastMiss: null,
    lastTakeT: 0,
    lockoutT: 0,
    lockoutUntil: undefined,
    misses: 0,
    notice: null,
    now,
    over: false,
    selected: [],
    startedAt: Date.now(),
    t0: now(),
    takes: 0,
  };
}

/**
 * Full deck, timed trials (reqs 4, 7, 8), and the fixed find-all and daily
 * boards (reqs 9, 14), where found sets stay on the board. Every claim is
 * logged as `{t, cards}` (req 6) with `t` floored, so the client's lockout and
 * trial-end checks match the server replay's integer comparisons exactly.
 */
export function useBoardGame(
  mode: BoardMode,
  seed: string,
  onFinish: (r: LocalResult) => void,
  id?: string,
  ranked = false,
) {
  const trialMs = TRIAL_MS[mode];
  const ref = useRef<Game>(null);
  ref.current ??= newGame(mode, seed, trialMs, id, ranked);
  const g = ref.current;
  const fixed = g.k > 0;
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [elapsed, setElapsed] = useState(0);
  // Converts a practice lockout deadline back to `performance.now()` for the board.
  const paused = usePausedMs();
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  const finish = (durationMs: number) => {
    if (g.over) return;
    g.over = true;
    g.selected = [];
    onFinishRef.current({
      challengeId: null,
      durationMs,
      events: g.events,
      id: g.id,
      localDate: localDate(new Date(g.startedAt)),
      meanMs: null,
      misses: g.misses,
      mode,
      score: trialMs === undefined ? durationMs : g.takes,
      seed,
      startedAt: g.startedAt,
      uid: null,
    });
  };

  useEffect(() => {
    const id = setInterval(() => {
      const t = g.now() - g.t0;
      if (trialMs !== undefined && t >= trialMs) {
        clearInterval(id);
        finish(trialMs);
      }
      // Whole seconds, so this tick re-renders the board only when the clock changes.
      setElapsed(Math.floor(t / 1000));
    }, 100);
    return () => clearInterval(id);
    // The game object and mode are fixed for this hook's lifetime.
  }, []);

  const tap = (id: number) => {
    const t = Math.floor(g.now() - g.t0);
    if (g.over || t < g.lockoutT || (trialMs !== undefined && t > trialMs)) return false;
    // A ranked game's clock counts device sleep but the overlay's deadline does not, so taps also
    // wait out the overlay rather than landing on a board still shown as locked.
    if (g.lockoutUntil !== undefined && performance.now() < g.lockoutUntil) return false;
    // A taken card stays drawn until the transition below commits.
    if (!g.deal.board.includes(id)) return false;
    const sel = g.selected.includes(id) ? g.selected.filter((x) => x !== id) : [...g.selected, id];
    const fresh =
      sel.length === 3 &&
      isSet(sel[0], sel[1], sel[2]) &&
      !(fixed && g.found.some((s) => sameSet(s, sel)));
    // The replay validator rejects a take under 400 ms after the last one or the start
    // (req 6); the tap is ignored rather than recording a log the server would reject.
    if (fresh && t - g.lastTakeT < MIN_TAKE_GAP_MS) return false;
    if (sel.length < 3) feedback.tap();
    g.selected = sel.length < 3 ? sel : [];
    if (sel.length === 3) {
      g.events.push({ cards: sel, t });
      if (!isSet(sel[0], sel[1], sel[2])) {
        g.misses++;
        g.lastMiss = { cards: sel, n: g.misses };
        g.lockoutT = t + LOCKOUT_MS;
        if (ranked) g.lockoutUntil = performance.now() + LOCKOUT_MS;
        feedback.miss();
      } else if (fixed && g.found.some((s) => sameSet(s, sel))) {
        // Legal, no penalty, and nothing changes (reqs 6, 9).
        feedback.tap();
        g.notice = "Already found";
        clearTimeout(noticeTimer.current);
        noticeTimer.current = setTimeout(() => {
          g.notice = null;
          rerender();
        }, 1200);
      } else {
        g.takes++;
        g.lastTake = { cards: sel, n: g.takes };
        g.lastTakeT = t;
        feedback.set();
        if (fixed) {
          g.found.push(sel);
          if (g.found.length === g.k) finish(t);
        } else {
          g.deal = takeSet(g.deal, sel).state;
          if (trialMs === undefined && isOver(g.deal)) finish(t);
        }
      }
    }
    // The haptic starts from a later JS task (see feedback.ts): a synchronous render would go first,
    // and a transition queues behind it. `g` is already final.
    startTransition(rerender);
  };

  return {
    board: g.deal.board,
    deckLeft: g.deal.deck.length,
    elapsed,
    found: g.found,
    k: g.k,
    lastTake: g.lastTake,
    lastMiss: g.lastMiss,
    lockoutUntil: ranked ? g.lockoutUntil : g.lockoutT > 0 ? g.t0 + g.lockoutT + paused : undefined,
    misses: g.misses,
    notice: g.notice,
    selected: g.selected,
    takes: g.takes,
    tap,
    trialMs,
  };
}
