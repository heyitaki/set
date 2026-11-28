import type { WeaknessProfile } from "@set/core";
import { useEffect, useState } from "react";
import { api } from "./api";
import { useGamesVersion } from "./db";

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
}

/** GET /stats reply, backing reqs 31-34. */
export interface Stats {
  activity: { games: number; localDate: string }[];
  multiplayer: {
    games: number;
    rating: number | null;
    ratingHistory: { at: number; rating: number }[];
    setsPerGame: number | null;
    wins: number;
  };
  trends: TrendRow[];
  weakness: WeaknessProfile;
}

/**
 * The signed-in player's stats, refetched whenever they may have changed. Null while loading,
 * signed out, or offline; `error` is set when the last fetch failed.
 */
export function useStats(uid: string | undefined): { error: boolean; stats: Stats | null } {
  const games = useGamesVersion();
  const [state, setState] = useState<{ error: boolean; stats: Stats | null }>({
    error: false,
    stats: null,
  });
  useEffect(() => {
    if (!uid) return setState({ error: false, stats: null });
    let live = true;
    api<Stats>("/stats", { uid }).then(
      (stats) => live && setState({ error: false, stats }),
      () => live && setState((s) => ({ ...s, error: true })),
    );
    return () => {
      live = false;
    };
  }, [uid, games]);
  return state;
}
