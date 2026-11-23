import { compareResults, type Mode, type RankedResult } from "@trios/core";

export const SOLO_BOARD_MODES = ["full", "trial60", "trial180"] as const;
export type SoloBoardMode = (typeof SOLO_BOARD_MODES)[number];

export const isSoloBoardMode = (m: unknown): m is SoloBoardMode =>
  SOLO_BOARD_MODES.includes(m as SoloBoardMode);

export const MODE_TITLES: Record<Mode, string> = {
  daily: "Daily",
  findall: "Find all",
  full: "Full deck",
  isset: "Is it a set?",
  third: "Third card",
  trial180: "Trial 3 min",
  trial60: "Trial 60s",
};

const isTimed = (mode: Mode) => mode === "full" || mode === "findall" || mode === "daily";
const isTrial = (mode: Mode) => mode === "trial60" || mode === "trial180";

/** `m:ss.t` for a duration in ms. */
export function formatMs(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const s = Math.floor(tenths / 10);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}.${tenths % 10}`;
}

/** The mode's primary metric (req 31), as shown on the Results screen. */
export function formatScore(mode: Mode, r: RankedResult): string {
  if (isTimed(mode)) return formatMs(r.durationMs);
  if (isTrial(mode)) return `${r.score} ${r.score === 1 ? "set" : "sets"}`;
  return `${r.score} correct`;
}

/** Personal-best delta by the per-mode leaderboard ordering (req 15). */
export function bestDelta(mode: Mode, r: RankedResult, best: RankedResult | null): string {
  if (!best) return "First game in this mode";
  const better = compareResults(mode, r, best) < 0;
  let gain: number;
  let amount: string;
  if (isTimed(mode)) {
    gain = best.durationMs - r.durationMs;
    amount = `${(Math.abs(gain) / 1000).toFixed(1)} s`;
  } else {
    gain = r.score - best.score;
    const unit = isTrial(mode) ? (Math.abs(gain) === 1 ? "set" : "sets") : "correct";
    amount = `${Math.abs(gain)} ${unit}`;
  }
  if (better) return gain > 0 ? `New personal best, ${amount} better` : "New personal best";
  return gain === 0 ? "Tied with your best" : `${amount} behind your best`;
}
