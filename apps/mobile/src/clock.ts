import { AppState } from "react-native";

// Drill clocks stop while the app is not active: backgrounded, the app switcher, Control Center,
// a call. `performance.now()` keeps counting through all of those.
let pausedMs = 0;
let pausedAt: number | null = null;

AppState.addEventListener("change", (state) => {
  const now = performance.now();
  if (state !== "active") pausedAt ??= now;
  else if (pausedAt !== null) {
    pausedMs += now - pausedAt;
    pausedAt = null;
  }
});

/** `performance.now()` less the time spent outside the active state; frozen while paused. */
export function activeNow(): number {
  return (pausedAt ?? performance.now()) - pausedMs;
}

/** The pause time taken off so far: adding it turns an `activeNow()` stamp into a `performance.now()` one. */
export function totalPausedMs(): number {
  return pausedMs;
}
