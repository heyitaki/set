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
import { activeNow, totalPausedMs } from "../clock";
import { type LocalResult, localDate } from "../db";
import { feedback } from "../feedback";
import { type BoardMode, DRILL_MODES } from "../modes";

interface Game {
  deal: DealState;
  events: BoardEvent[];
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
  misses: number;
  /** Set by a re-claim of a found set (req 9). */
  notice: string | null;
  over: boolean;
  selected: number[];
  startedAt: number;
  /** When the first board was shown, by the hook's `now()`; event `t` counts from here. */
  t0: number;
  takes: number;
}

const sameSet = (a: number[], b: number[]) => a.every((c) => b.includes(c));

function newGame(mode: BoardMode, seed: string, trialMs: number | undefined, now: number): Game {
  const fixed = mode === "findall" || mode === "daily" ? findAllBoard(seed) : null;
  return {
    // A fixed board never deals, so its deck stays empty.
    deal: fixed
      ? { board: fixed.board, deck: [], endless: false, refills: 0, seed }
      : startDeal(seed, trialMs !== undefined).state,
    events: [],
    found: [],
    k: fixed?.k ?? 0,
    lastTake: null,
    lastMiss: null,
    lastTakeT: 0,
    lockoutT: 0,
    misses: 0,
    notice: null,
    over: false,
    selected: [],
    startedAt: Date.now(),
    t0: now,
    takes: 0,
  };
}

/**
 * Full deck, timed trials (reqs 4, 7, 8), and the fixed find-all and daily
 * boards (reqs 9, 14), where found sets stay on the board. Every claim is
 * logged as `{t, cards}` (req 6) with `t` floored, so the client's lockout and
 * trial-end checks match the server replay's integer comparisons exactly.
 */
export function useBoardGame(mode: BoardMode, seed: string, onFinish: (r: LocalResult) => void) {
  const trialMs = TRIAL_MS[mode];
  // Only drills (here, find all) stop their clock while the app is not active.
  const drill = (DRILL_MODES as readonly string[]).includes(mode);
  const now = drill ? activeNow : () => performance.now();
  const ref = useRef<Game>(null);
  ref.current ??= newGame(mode, seed, trialMs, now());
  const g = ref.current;
  const fixed = g.k > 0;
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [elapsed, setElapsed] = useState(0);
  // Converts the lockout deadline back to `performance.now()` for the board; the tick picks up a
  // new total soon after a resume.
  const [paused, setPaused] = useState(() => (drill ? totalPausedMs() : 0));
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
      id: randomCode(16),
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
      const t = now() - g.t0;
      if (drill) setPaused(totalPausedMs());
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
    const t = Math.floor(now() - g.t0);
    if (g.over || t < g.lockoutT || (trialMs !== undefined && t > trialMs)) return;
    // A taken card stays drawn until the transition below commits.
    if (!g.deal.board.includes(id)) return;
    const sel = g.selected.includes(id) ? g.selected.filter((x) => x !== id) : [...g.selected, id];
    const fresh =
      sel.length === 3 &&
      isSet(sel[0], sel[1], sel[2]) &&
      !(fixed && g.found.some((s) => sameSet(s, sel)));
    // The replay validator rejects a take under 400 ms after the last one or the start
    // (req 6); the tap is ignored rather than recording a log the server would reject.
    if (fresh && t - g.lastTakeT < MIN_TAKE_GAP_MS) return;
    if (sel.length < 3) feedback.tap();
    g.selected = sel.length < 3 ? sel : [];
    if (sel.length === 3) {
      g.events.push({ cards: sel, t });
      if (!isSet(sel[0], sel[1], sel[2])) {
        g.misses++;
        g.lastMiss = { cards: sel, n: g.misses };
        g.lockoutT = t + LOCKOUT_MS;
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
    lockoutUntil: g.lockoutT > 0 ? g.t0 + g.lockoutT + paused : undefined,
    misses: g.misses,
    notice: g.notice,
    selected: g.selected,
    takes: g.takes,
    tap,
    trialMs,
  };
}
