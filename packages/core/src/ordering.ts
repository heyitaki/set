import type { Mode } from "./seeds";

/** The result fields leaderboards and personal bests rank by. */
export interface RankedResult {
  durationMs: number;
  /** Drills: mean response ms. */
  meanMs: number | null;
  misses: number;
  /** Server receipt time (epoch ms), the final tie-break when known. */
  receivedAt?: number;
  /** Trials: sets found; drills: correct answers. */
  score: number;
}

/**
 * Per-mode ordering (reqs 14, 15): negative when `a` ranks above `b`. Full
 * deck, find-all, and daily by duration then misses; trials by score
 * descending then misses; drills by correct descending then mean ms. Earlier
 * submission breaks any remaining tie.
 */
export function compareResults(mode: Mode, a: RankedResult, b: RankedResult): number {
  let d: number;
  switch (mode) {
    case "full":
    case "findall":
    case "daily":
      d = a.durationMs - b.durationMs || a.misses - b.misses;
      break;
    case "trial60":
    case "trial180":
      d = b.score - a.score || a.misses - b.misses;
      break;
    case "isset":
    case "third":
      d = b.score - a.score || (a.meanMs ?? 0) - (b.meanMs ?? 0);
      break;
  }
  return d || (a.receivedAt ?? 0) - (b.receivedAt ?? 0);
}
