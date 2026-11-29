import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";
import type { StatsWindow } from "./stats";
import type { Theme } from "./themes";

export type Settings = {
  theme: Theme["id"];
  /** The app's own light or dark mode; the phone's system appearance is ignored. */
  appearance: "light" | "dark";
  sounds: boolean;
  haptics: boolean;
  statsWindow: StatsWindow | null;
};

const KEY = "settings";
// Sounds and haptics default on (req 37); Classic is the default theme (req 36). Light is the
// default appearance, so installs from before the setting start in light too.
const DEFAULTS: Settings = {
  theme: "classic",
  appearance: "light",
  sounds: true,
  haptics: true,
  statsWindow: null,
};

let current: Settings | null = null;
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    const saved = JSON.parse(Storage.getItemSync(KEY) ?? "{}");
    // Read only today's keys over their defaults: a setting added later picks up its default, and
    // a removed one left in storage on older installs is dropped on the next write.
    return Object.fromEntries(
      Object.entries(DEFAULTS).map(([k, v]) => [k, saved[k] ?? v]),
    ) as Settings;
  } catch {
    return DEFAULTS;
  }
}

export function getSettings(): Settings {
  return (current ??= load());
}

export function updateSettings(patch: Partial<Settings>): void {
  current = { ...getSettings(), ...patch };
  Storage.setItemSync(KEY, JSON.stringify(current));
  if (patch.appearance) applyAppearance();
  listeners.forEach((l) => l());
}

/**
 * Overrides the system appearance for every window, so `useColorScheme` and native controls
 * (headers, switches, alerts) follow the setting. The root layout calls it before its first render.
 */
export function applyAppearance(): void {
  Appearance.setColorScheme(getSettings().appearance);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings);
}
