import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

// Practice clocks stop while the app is not active: backgrounded, the app switcher, Control Center,
// a call.
let pausedMs = 0;
// Route modules load lazily, so this can first load mid-pause, and the change listener never
// replays the current state. "unknown" says nothing about a pause, so it counts as active.
let pausedAt: number | null =
  AppState.currentState === "inactive" || AppState.currentState === "background"
    ? performance.now()
    : null;
const listeners = new Set<() => void>();

AppState.addEventListener("change", (state) => {
  const now = performance.now();
  if (state !== "active" && pausedAt === null) pausedAt = now;
  else if (state === "active" && pausedAt !== null) {
    pausedMs += now - pausedAt;
    pausedAt = null;
  } else return;

  // One synchronous notify per real transition, so the cover and the lockout deadline move in
  // the same commit.
  listeners.forEach((listener) => listener());
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** `performance.now()` less the time spent outside the active state; frozen while paused. */
export function activeNow(): number {
  return (pausedAt ?? performance.now()) - pausedMs;
}

/** One ranked game's elapsed ms: counts device sleep (Date) and never goes back when the clock is set back (performance). */
export function rankedClock(): () => number {
  const p0 = performance.now();
  const d0 = Date.now();
  let high = 0;
  return () => (high = Math.max(high, performance.now() - p0, Date.now() - d0));
}

/** False while the app is not active (solo games show the pause cover). */
export function useAppActive(): boolean {
  return useSyncExternalStore(subscribe, () => pausedAt === null);
}

/** The pause time taken off so far: adding it turns an `activeNow()` stamp into a `performance.now()` one. */
export function usePausedMs(): number {
  return useSyncExternalStore(subscribe, () => pausedMs);
}
