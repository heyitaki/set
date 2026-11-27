import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";
import type { Theme } from "./themes";

export type Settings = {
  theme: Theme["id"];
  sounds: boolean;
  haptics: boolean;
};

const KEY = "settings";
// Sounds and haptics default on (req 37); Classic is the default theme (req 36).
const DEFAULTS: Settings = { theme: "classic", sounds: true, haptics: true };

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
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings);
}
