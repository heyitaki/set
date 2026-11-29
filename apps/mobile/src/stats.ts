import type { WeaknessProfile } from "@set/core";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { api } from "./api";
import { localDate, useGamesVersion } from "./db";

export type StatsWindow = "30d" | "3m" | "all";

export function windowStart(w: Exclude<StatsWindow, "all">, now: Date): string {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  if (w === "30d") return localDate(new Date(y, m, d - 29));
  const lastDay = new Date(y, m - 2, 0).getDate();
  return localDate(new Date(y, m - 3, Math.min(d, lastDay)));
}

/** One mode's validated results on one local day (GET /stats `trends`). */
export interface TrendRow {
  avgDurationMs: number | null;
  avgMeanMs: number | null;
  avgScore: number | null;
  games: number;
  localDate: string;
  maxScore: number | null;
  minDurationMs: number | null;
  minMeanMs: number | null;
  /** A solo mode, or `multiplayer` with sets per game in the score columns. */
  mode: string;
  wins?: number | null;
}

/** GET /stats reply, backing reqs 31-34. */
export interface Stats {
  activity: { games: number; localDate: string }[];
  datedSince?: number | null;
  multiplayer: {
    games: number;
    rating: number | null;
    /** A server that sends `weaknessSince` always sends `localDate`. */
    ratingHistory: { at: number; localDate?: string; rating: number }[];
    setsPerGame: number | null;
    wins: number;
  };
  trends: TrendRow[];
  weakness: WeaknessProfile;
  weaknessSince?: Record<string, WeaknessProfile>;
}

export function statsSince(stats: Stats, from: string | null): Stats {
  if (from === null || !stats.weaknessSince) return stats;
  const trends = stats.trends.filter((r) => r.localDate >= from);
  const multiplayer = trends.filter((r) => r.mode === "multiplayer");
  const games = multiplayer.reduce((n, r) => n + r.games, 0);
  return {
    ...stats,
    trends,
    multiplayer: {
      ...stats.multiplayer,
      games,
      wins: multiplayer.reduce((n, r) => n + (r.wins ?? 0), 0),
      setsPerGame: games
        ? multiplayer.reduce((n, r) => n + r.games * (r.avgScore ?? 0), 0) / games
        : null,
      // By the game's own date, like the games above, whatever the phone's time zone now.
      ratingHistory: stats.multiplayer.ratingHistory.filter((h) => h.localDate! >= from),
    },
    weakness: stats.weaknessSince[from],
  };
}

interface StatsState {
  error: boolean;
  starts: Record<Exclude<StatsWindow, "all">, string> | null;
  stats: Stats | null;
}

/**
 * The signed-in player's stats, refetched whenever they may have changed. Null while loading,
 * signed out, or offline; `error` is set when the last fetch failed. `windows` also asks for the
 * 30-day and 3-month weakness, and `starts` are the dates that reply used.
 */
export function useStats(uid: string | undefined, windows = false): StatsState {
  const games = useGamesVersion();
  const [state, setState] = useState<StatsState>({
    error: false,
    starts: null,
    stats: null,
  });
  // A new day moves the windows: checked on each render, at local midnight, and on coming back.
  const [resumed, resume] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "active" && resume((n) => n + 1));
    return () => sub.remove();
  }, []);
  const today = localDate(new Date());
  // Armed again after each wake: a clock or time zone set back fires it before the day changes.
  useEffect(() => {
    const now = new Date();
    const deadline = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const t = setTimeout(() => resume((n) => n + 1), deadline - Date.now());
    return () => clearTimeout(t);
  }, [today, resumed]);
  useEffect(() => {
    if (!uid) return setState({ error: false, starts: null, stats: null });
    let live = true;
    const now = new Date();
    const starts = windows
      ? { "30d": windowStart("30d", now), "3m": windowStart("3m", now) }
      : null;
    const path = starts ? `/stats?since=${starts["30d"]}&since=${starts["3m"]}` : "/stats";
    api<Stats>(path, { uid }).then(
      (stats) => live && setState({ error: false, starts, stats }),
      () => live && setState((s) => ({ ...s, error: true })),
    );
    return () => {
      live = false;
    };
    // Only a request with dates has a reply that a new day changes.
  }, [uid, games, windows && today]);
  return state;
}
