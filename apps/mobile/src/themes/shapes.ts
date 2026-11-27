// CLASSIC_SHAPES' diamond and capsule are copied from card-themes.html (req 36), unchanged. The
// wave was redrawn at the owner's request (2026-11-26): the source's tapered sine ribbon did not read
// as the classic squiggle.

export type Shape = { vb: string; d: string };

export type Theme = {
  id: "classic" | "bold";
  name: string;
  desc: string;
  page: string;
  card: string;
  /** CSS box-shadow string; React Native's `boxShadow` style accepts it as is. */
  cardShadow: string;
  selRing: string;
  text: string;
  colors: [string, string, string];
  names: [string, string, string];
  /** Colorblind palette and the corner letter per color. */
  cb: [string, string, string];
  cbNames: [string, string, string];
  stroke: number;
  stripe: { dir: "h" | "d"; gap: number; w: number };
  /** Symbol width as a percentage of the card width. */
  w: string;
  shapes: [Shape, Shape, Shape];
};

// Vertical shapes use viewBox 0 0 50 100; squat ones use 0 0 50 50.
const V = "0 0 50 100";

// Wave: a chunky S with fat rounded lobes at opposite ends and a narrower waist, drawn upright as
// six cubics; the second three are the first three turned 180 degrees about the center (25, 50).
const WAVE =
  "M30 96 C15 96 4 87 4 72 C4 57 20 44 20 33 C20 20 10 4 20 4 " +
  "C35 4 46 13 46 28 C46 43 30 56 30 67 C30 80 40 96 30 96 Z";

export const CLASSIC_SHAPES: [Shape, Shape, Shape] = [
  { vb: V, d: "M25 4 L46 50 L25 96 L4 50 Z" },
  { vb: V, d: "M25 4 A19 19 0 0 1 44 23 V77 A19 19 0 0 1 6 77 V23 A19 19 0 0 1 25 4 Z" },
  { vb: V, d: WAVE },
];

/** Accessibility names for CLASSIC_SHAPES, from the source's label(). */
export const CLASSIC_SHAPE_NAMES = ["diamond", "capsule", "wave"];
