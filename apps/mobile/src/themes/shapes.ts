// Copied from card-themes.html (req 36): CLASSIC_SHAPES and wavePath(), unchanged.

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

// Wave: a ribbon whose centerline is a full sine period, tapered to round ends, so it never reads as the capsule.
export function wavePath(): string {
  const N = 48,
    A = 10,
    L: [number, number][] = [],
    R: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N,
      y = 5 + 90 * t,
      cx = 25 + A * Math.sin(2 * Math.PI * t);
    const dx = ((A * 2 * Math.PI) / 90) * Math.cos(2 * Math.PI * t),
      len = Math.hypot(1, dx);
    const hw = 11 * Math.pow(Math.sin(Math.PI * t), 0.3),
      nx = hw / len,
      ny = (-hw * dx) / len;
    L.push([cx - nx, y - ny]);
    R.push([cx + nx, y + ny]);
  }
  const pts = [...R, ...L.reverse()].map(([x, y]) => x.toFixed(2) + " " + y.toFixed(2));
  return "M" + pts.join(" L") + " Z";
}

export const CLASSIC_SHAPES: [Shape, Shape, Shape] = [
  { vb: V, d: "M25 4 L46 50 L25 96 L4 50 Z" },
  { vb: V, d: "M25 4 A19 19 0 0 1 44 23 V77 A19 19 0 0 1 6 77 V23 A19 19 0 0 1 25 4 Z" },
  { vb: V, d: wavePath() },
];

/** Accessibility names for CLASSIC_SHAPES, from the source's label(). */
export const CLASSIC_SHAPE_NAMES = ["diamond", "capsule", "wave"];
