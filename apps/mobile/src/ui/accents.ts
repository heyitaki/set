import { useColorScheme } from "react-native";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { DARK, LIGHT } from "./colors";

/** Index into a theme's three inks: 0 red, 1 green, 2 purple (blue in Bold). */
export type Ink = 0 | 1 | 2;

/** The ink that carries actions: primary buttons, tinted buttons, links, the back chevron. */
export const ACTION_INK: Ink = 2;

export type Accents = {
  /** The three card inks at full strength, for fills under white glyphs or text. */
  fill: [string, string, string];
  /** The same inks lifted for text, icons and strokes on the scheme's background. */
  text: [string, string, string];
  /** The action ink washed into the background, solid so drifting cards never show through:
   * tinted buttons and round icon buttons. */
  tinted: string;
};

/** `a` moved `t` of the way toward `b`, both `#rrggbb`. */
function mix(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const ch = (shift: number) => {
    const u = (x >> shift) & 255;
    const v = (y >> shift) & 255;
    return Math.round(u + (v - u) * t)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

/**
 * Chrome accents are the chosen card theme's inks, so the app and the board share one palette.
 * Dark mode lifts them toward white for contrast on black; the theme files stay untouched.
 */
export function useAccents(): Accents {
  const { theme } = useSettings();
  const dark = useColorScheme() === "dark";
  const fill = themeById(theme).colors;
  const text = dark ? (fill.map((c) => mix(c, "#FFFFFF", 0.35)) as Accents["text"]) : fill;
  const ground = (dark ? DARK : LIGHT).groupedBackground;
  return { fill, text, tinted: mix(ground, text[ACTION_INK], dark ? 0.24 : 0.14) };
}
