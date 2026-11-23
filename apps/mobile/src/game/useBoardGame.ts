import {
  type BoardEvent,
  type DealState,
  isOver,
  isSet,
  LOCKOUT_MS,
  randomCode,
  startDeal,
  takeSet,
  TRIAL_MS,
} from "@trios/core";
import { useEffect, useReducer, useRef, useState } from "react";
import { type LocalResult, localDate } from "../db";
import { feedback } from "../feedback";
import type { SoloBoardMode } from "../modes";

interface Game {
  deal: DealState;
  events: BoardEvent[];
  /** Elapsed ms at which the current lockout ends (req 12). */
  lockoutT: number;
  misses: number;
  over: boolean;
  selected: number[];
  startedAt: number;
  /** `performance.now()` when the first board was shown; event `t` counts from here. */
  t0: number;
  takes: number;
}

/**
 * Full deck and timed trials (reqs 4, 7, 8) on `@trios/core`. Every claim is
 * logged as `{t, cards}` (req 6) with `t` floored, so the client's lockout and
 * trial-end checks match the server replay's integer comparisons exactly.
 */
export function useBoardGame(
  mode: SoloBoardMode,
  seed: string,
  onFinish: (r: LocalResult) => void,
) {
  const trialMs = TRIAL_MS[mode];
  const ref = useRef<Game>(null);
  ref.current ??= {
    deal: startDeal(seed, trialMs !== undefined).state,
    events: [],
    lockoutT: 0,
    misses: 0,
    over: false,
    selected: [],
    startedAt: Date.now(),
    t0: performance.now(),
    takes: 0,
  };
  const g = ref.current;
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [elapsed, setElapsed] = useState(0);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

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
      const t = performance.now() - g.t0;
      if (trialMs !== undefined && t >= trialMs) {
        clearInterval(id);
        finish(trialMs);
      }
      setElapsed(t);
    }, 100);
    return () => clearInterval(id);
    // The game object and mode are fixed for this hook's lifetime.
  }, []);

  const tap = (id: number) => {
    const t = Math.floor(performance.now() - g.t0);
    if (g.over || t < g.lockoutT || (trialMs !== undefined && t > trialMs)) return;
    feedback.tap();
    const sel = g.selected.includes(id) ? g.selected.filter((x) => x !== id) : [...g.selected, id];
    g.selected = sel.length < 3 ? sel : [];
    if (sel.length === 3) {
      g.events.push({ cards: sel, t });
      if (isSet(sel[0], sel[1], sel[2])) {
        g.takes++;
        g.deal = takeSet(g.deal, sel).state;
        feedback.set();
        if (trialMs === undefined && isOver(g.deal)) finish(t);
      } else {
        g.misses++;
        g.lockoutT = t + LOCKOUT_MS;
        feedback.miss();
      }
    }
    rerender();
  };

  return {
    board: g.deal.board,
    deckLeft: g.deal.deck.length,
    elapsed,
    lockoutUntil: g.lockoutT > 0 ? g.t0 + g.lockoutT : undefined,
    misses: g.misses,
    selected: g.selected,
    takes: g.takes,
    tap,
    trialMs,
  };
}
