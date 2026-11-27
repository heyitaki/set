import { useMemo } from "react";
import { useColorScheme } from "react-native";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { DARK, LIGHT } from "./colors";

/** Index into a theme's three inks: 0 red, 1 green, 2 purple (blue in Bold). */
export type Ink = 0 | 1 | 2;

/**
 * Each ink owns a part of the app. Purple: friends, the daily, account and generic actions.
 * Green: solo play, progress and stats. Red: drills, practice and misses.
 */
export const ACTION_INK: Ink = 2;
export const SOLO_INK: Ink = 1;
export const DRILL_INK: Ink = 0;

type Trio = [string, string, string];

export type Accents = {
  /** The inks as solid surfaces under white text or glyphs, darkened where needed to 4.5:1. */
  fill: Trio;
  /** The inks as text, icons and strokes on the scheme's background, at 4.5:1 or better. */
  text: Trio;
  /** Each ink washed into the background, solid so drifting cards never show through: tinted
   * buttons and round icon buttons. */
  tint: Trio;
};

const rgb = (c: string) => [16, 8, 0].map((s) => (parseInt(c.slice(1), 16) >> s) & 255);

/** `a` moved `t` of the way toward `b`, both `#rrggbb`. */
function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x
    .map((u, i) =>
      Math.round(u + (y[i]! - u) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** WCAG contrast ratio of two `#rrggbb` colors. */
export function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = rgb(c).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** `c` moved toward `toward` from `start`, in small steps, until it reaches 4.5:1 on every ground. */
function legible(c: string, grounds: string[], toward: string, start = 0): string {
  let t = start;
  let out = mix(c, toward, t);
  while (grounds.some((g) => contrast(out, g) < 4.5) && t < 1) {
    t = Math.min(t + 0.04, 1);
    out = mix(c, toward, t);
  }
  return out;
}

/**
 * Chrome accents are the chosen card theme's inks, so the app and the board share one palette.
 * They are nudged only as far as contrast needs; the theme files stay untouched.
 */
export function accentsFor(themeId: string, dark: boolean): Accents {
  const inks = themeById(themeId).colors;
  const scheme = dark ? DARK : LIGHT;
  const ground = scheme.groupedBackground;
  // Dark mode lifts the inks a third of the way to white: the raw inks look muddy on black.
  const lift = dark ? 0.35 : 0;
  const toward = dark ? "#FFFFFF" : "#000000";
  const tint = inks.map((c) => mix(ground, mix(c, toward, lift), dark ? 0.24 : 0.14)) as Trio;
  return {
    fill: inks.map((c) => legible(c, ["#FFFFFF"], "#000000")) as Trio,
    // Accent text sits on the page, inside list cells, and on its own tinted button.
    text: inks.map((c, i) =>
      legible(c, [ground, scheme.groupedCell, tint[i]!], toward, lift),
    ) as Trio,
    tint,
  };
}

export function useAccents(): Accents {
  const { theme } = useSettings();
  const dark = useColorScheme() === "dark";
  return useMemo(() => accentsFor(theme, dark), [theme, dark]);
}
