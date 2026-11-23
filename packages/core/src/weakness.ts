import { setMask } from "./cards";
import { setsOn } from "./dealing";

/** Per-type counters, matching the `type_stats` columns (Data model). */
export interface TypeStat {
  drillAttempts: number;
  drillCorrect: number;
  drillMs: number;
  opportunities: number;
  takes: number;
  totalMs: number;
}

/** Indexed by set type mask 1-15; index 0 is unused. */
export type TypeStats = TypeStat[];

export function emptyTypeStats(): TypeStats {
  return Array.from({ length: 16 }, () => ({
    drillAttempts: 0,
    drillCorrect: 0,
    drillMs: 0,
    opportunities: 0,
    takes: 0,
    totalMs: 0,
  }));
}

/**
 * Changing board (req 32): one opportunity per type present on `board`, once
 * per type however many sets of it. Call once per interval between board
 * changes; multiplayer calls it only for intervals the player was connected.
 */
export function addBoardOpportunities(stats: TypeStats, board: readonly number[]): void {
  const present = new Set(setsOn(board).map(([a, b]) => setMask(a, b)));
  for (const m of present) stats[m].opportunities++;
}

/** Fixed board (req 32): each set on it is one opportunity of its type. */
export function addFixedBoardOpportunities(stats: TypeStats, board: readonly number[]): void {
  for (const [a, b] of setsOn(board)) stats[setMask(a, b)].opportunities++;
}

/** A take of a set of type `mask`, `ms` after the board last changed (or the previous find). */
export function addTake(stats: TypeStats, mask: number, ms: number): void {
  stats[mask].takes++;
  stats[mask].totalMs += ms;
}

export function addDrillAnswer(stats: TypeStats, mask: number, correct: boolean, ms: number): void {
  stats[mask].drillAttempts++;
  if (correct) stats[mask].drillCorrect++;
  stats[mask].drillMs += ms;
}

/** Opportunities a type needs before it can be flagged (req 32). */
export const WEAK_MIN_OPPORTUNITIES = 30;

export interface WeaknessRow {
  drillAccuracy: number | null;
  drillMeanMs: number | null;
  flagged: boolean;
  mask: number;
  /** Mean ms per take. */
  meanMs: number | null;
  opportunities: number;
  rate: number | null;
  takes: number;
}

export interface WeaknessProfile {
  overallRate: number | null;
  /** Up to two flagged masks, lowest rate first, that get "Practice this". */
  practice: number[];
  /** One row per mask 1-15. */
  rows: WeaknessRow[];
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

/** Req 32's take rates and weak-type flags from summed per-type stats. */
export function weaknessProfile(stats: TypeStats): WeaknessProfile {
  let takes = 0;
  let opportunities = 0;
  for (let m = 1; m < 16; m++) {
    takes += stats[m].takes;
    opportunities += stats[m].opportunities;
  }
  const overallRate = ratio(takes, opportunities);
  const rows = stats.slice(1).map((s, i): WeaknessRow => {
    const rate = ratio(s.takes, s.opportunities);
    return {
      drillAccuracy: ratio(s.drillCorrect, s.drillAttempts),
      drillMeanMs: ratio(s.drillMs, s.drillAttempts),
      // rate <= 0.8 * overall, cross-multiplied so the boundary is exact.
      flagged:
        s.opportunities >= WEAK_MIN_OPPORTUNITIES &&
        5 * s.takes * opportunities <= 4 * takes * s.opportunities,
      mask: i + 1,
      meanMs: ratio(s.totalMs, s.takes),
      opportunities: s.opportunities,
      rate,
      takes: s.takes,
    };
  });
  const practice = rows
    .filter((r) => r.flagged)
    .sort((a, b) => (a.rate as number) - (b.rate as number) || a.mask - b.mask)
    .slice(0, 2)
    .map((r) => r.mask);
  return { overallRate, practice, rows };
}
