import { bold } from "./bold";
import { classic } from "./classic";
import type { Theme } from "./shapes";

export type { Theme } from "./shapes";

/** Classic first: it is the default. */
export const THEMES: Theme[] = [classic, bold];

export function themeById(id: string): Theme {
  return THEMES.find((t) => t.id === id) ?? classic;
}
