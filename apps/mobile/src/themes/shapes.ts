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
  stroke: number;
  stripe: { dir: "h" | "d"; gap: number; w: number };
  /** Symbol width as a percentage of the card width. */
  w: string;
  shapes: [Shape, Shape, Shape];
};

// Vertical shapes use viewBox 0 0 50 100; squat ones use 0 0 50 50.
const V = "0 0 50 100";

// Squiggle fitted to a photo of the physical card: six cubics with a vertical tangent at every
// joint, the last three being the first three turned 180 degrees about the center (25, 50).
const SQUIGGLE =
  "M44.1 33.8 C44.1 45.3 38.3 53.4 38.3 60.5 C38.3 70.8 46.9 79 46.9 84.6 C46.9 97.1 5.9 99.5 5.9 66.2 C5.9 54.7 11.7 46.6 11.7 39.5 C11.7 29.2 3.1 21 3.1 15.4 C3.1 2.9 44.1 0.5 44.1 33.8 Z";

export const CLASSIC_SHAPES: [Shape, Shape, Shape] = [
  { vb: V, d: "M25 4 L46 50 L25 96 L4 50 Z" },
  { vb: V, d: "M25 4 A19 19 0 0 1 44 23 V77 A19 19 0 0 1 6 77 V23 A19 19 0 0 1 25 4 Z" },
  { vb: V, d: SQUIGGLE },
];

/** Accessibility names for CLASSIC_SHAPES, from the source's label(). */
export const CLASSIC_SHAPE_NAMES = ["diamond", "capsule", "squiggle"];
