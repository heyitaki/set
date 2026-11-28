import {
  compareResults,
  dailySeed,
  MASKABLE_MODES,
  type Mode,
  MODES,
  newSeed,
  parseSeed,
  type RankedResult,
} from "@set/core";
import type { Href } from "expo-router";
import type { IconProps, Ink } from "./ui";

/** Home's Solo group (spec UI/UX). */
export const SOLO_BOARD_MODES = ["full", "trial60", "trial180"] as const;
/** Home's Drills group (spec UI/UX). */
export const DRILL_MODES = ["findall", "isset", "third"] as const;

export type BoardMode = Exclude<Mode, "isset" | "third">;

export const isMode = (m: unknown): m is Mode => MODES.includes(m as Mode);

/** The play route for `mode`; a practice variant (req 13) carries its mask. */
export function playHref(mode: Mode, targetMask?: number): Href {
  return targetMask === undefined ? `/solo/${mode}` : `/solo/${mode}?mask=${targetMask}`;
}

/**
 * The seed a play route runs: a given `seed` (dev links, challenges) if it is
 * well formed for `mode`, today's UTC daily, or a fresh random seed with the
 * practice mask when one is given. Null for a seed that does not fit the mode.
 */
export function seedFor(mode: Mode, seed?: string, mask?: string): string | null {
  if (seed) return parseSeed(seed)?.mode === mode ? seed : null;
  if (mode === "daily") return dailySeed(new Date());
  const m = Number(mask);
  const masked = MASKABLE_MODES.includes(mode) && Number.isInteger(m) && m >= 1 && m <= 15;
  return newSeed(mode, masked ? m : undefined);
}

export const MODE_TITLES: Record<Mode, string> = {
  daily: "Daily",
  findall: "Find all",
  full: "Full deck",
  isset: "Is it a set?",
  third: "Third card",
  trial180: "Trial 3 min",
  trial60: "Trial 60s",
};

export const MODE_SUBTITLES: Record<Exclude<Mode, "daily">, string> = {
  findall: "Find every set on one board",
  full: "Clear the whole deck",
  isset: "Yes or no, 20 rounds",
  third: "Pick the card that completes the set",
  trial180: "Most sets in 3 minutes",
  trial60: "Most sets in 60 seconds",
};

export const MODE_ICONS: Record<Mode, IconProps["name"]> = {
  daily: "calendar",
  findall: "square.grid.3x3",
  full: "rectangle.stack",
  isset: "questionmark.square",
  third: "plus.square",
  trial180: "timer",
  trial60: "timer",
};

/** Each mode family wears one card ink: solo green, drills red, the daily purple. */
export const MODE_INK: Record<Mode, Ink> = {
  daily: 2,
  findall: 0,
  full: 1,
  isset: 0,
  third: 0,
  trial180: 1,
  trial60: 1,
};

const isTimed = (mode: Mode) => mode === "full" || mode === "findall" || mode === "daily";
const isTrial = (mode: Mode) => mode === "trial60" || mode === "trial180";

/** The in-game clock: `m:ss`, or `h:mm:ss` from an hour; partial seconds round down. */
export function formatClock(seconds: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = pad(Math.floor(seconds) % 60);
  return h > 0 ? `${h}:${pad(m)}:${s}` : `${m}:${s}`;
}

/** `m:ss.t` for a duration in ms: results, stats and leaderboards. */
export function formatMs(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const s = Math.floor(tenths / 10);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}.${tenths % 10}`;
}

/** "1 set", "2 sets": a count with its noun in the right number. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The mode's primary metric (req 31), as shown on the Results screen. */
export function formatScore(mode: Mode, r: RankedResult): string {
  if (isTimed(mode)) return formatMs(r.durationMs);
  if (isTrial(mode)) return plural(r.score, "set");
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
  if (gain !== 0) return `${amount} behind your best`;
  // Same primary metric; the tie-breaker (misses or mean time) decides.
  return compareResults(mode, r, best) === 0 ? "Tied with your best" : "Just behind your best";
}

const ATTRIBUTES = ["count", "shape", "color", "fill"];

/** A set type (req 2's mask, count as bit 3) named by its all-different attributes. */
export function typeName(mask: number): string {
  const differ = ATTRIBUTES.filter((_, i) => mask & (8 >> i));
  if (differ.length === 1) return `Only ${differ[0]} differs`;
  if (differ.length === ATTRIBUTES.length) return "All four differ";
  const list = `${differ.slice(0, -1).join(", ")} and ${differ.at(-1)}`;
  return `${list[0].toUpperCase()}${list.slice(1)} differ`;
}
