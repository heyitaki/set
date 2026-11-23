import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";
import type { Theme } from "./themes";

export type Settings = {
  theme: Theme["id"];
  colorblind: boolean;
  sounds: boolean;
  haptics: boolean;
};

const KEY = "settings";
// Sounds and haptics default on (req 37); Classic is the default theme (req 36).
const DEFAULTS: Settings = { theme: "classic", colorblind: false, sounds: true, haptics: true };

let current: Settings | null = null;
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    // Spread over defaults so settings added later pick up their default.
    return { ...DEFAULTS, ...JSON.parse(Storage.getItemSync(KEY) ?? "{}") };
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
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings);
}
