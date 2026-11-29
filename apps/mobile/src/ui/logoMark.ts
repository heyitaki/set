// Dependency-free so scripts/make-icon.ts can draw the app icon from the same geometry.

/** The mark's colours: the capsule body, the eye whites, and the pupils and smile. */
export type MarkColors = { body: string; eye: string; face: string };

// A capsule 60 wide, its round end 8 below the box top, leaning 6 degrees about its base. The
// body runs to y = 108, past every box below, so each box crops it flat: it peeks over the edge.
const CX = 50;
const TOP = 8;
const W = 60;
const BASE = TOP + 100;

/**
 * The header and in-app box: the character's head and shoulders. Width over height is MARK_ASPECT.
 * The lean carries the capsule's left edge out to x = 12.7 and its right edge to 76.8 at the box
 * bottom, so the box starts at 10.7 to give both sides the same 2-unit margin.
 */
export const MARK_BOX = "10.7 2 68 74";
export const MARK_ASPECT = 68 / 74;
/** The app icon's square: the character centred, its head in the upper middle. */
export const ICON_BOX = "-15.4 -30.3 130.7 130.7";

/**
 * Spotter, the Set mark, as SVG markup: a capsule from the deck peeking up and glancing sideways,
 * as if it just spotted a set.
 */
export function logoSvg(
  { body, eye, face }: MarkColors,
  box = MARK_BOX,
  backdrop?: string,
): string {
  const r = W / 2;
  const ey = TOP + r * 1.02;
  const er = r * 0.3;
  const eyeAt = (x: number) =>
    `<circle cx="${x}" cy="${ey}" r="${er}" fill="${eye}"/>` +
    `<circle cx="${x + er * 0.42}" cy="${ey - er * 0.28}" r="${er * 0.52}" fill="${face}"/>`;
  const smile =
    `<path d="M${CX - r * 0.18} ${ey + r * 0.62} Q${CX + r * 0.12} ${ey + r * 0.86} ` +
    `${CX + r * 0.38} ${ey + r * 0.56}" fill="none" stroke="${face}" stroke-width="${r * 0.1}" ` +
    `stroke-linecap="round"/>`;
  const [x, y, w, h] = box.split(" ");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">` +
    (backdrop ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${backdrop}"/>` : "") +
    `<g transform="rotate(-6 ${CX} ${BASE})">` +
    `<path d="M${CX - r} ${BASE} V${TOP + r} A${r} ${r} 0 0 1 ${CX + r} ${TOP + r} V${BASE} Z" fill="${body}"/>` +
    `${eyeAt(CX - r * 0.38)}${eyeAt(CX + r * 0.38)}${smile}</g></svg>`
  );
}

export const rgb = (c: string) => [16, 8, 0].map((s) => (parseInt(c.slice(1), 16) >> s) & 255);

/** `a` moved `t` of the way toward `b`, both `#rrggbb`. */
export function mix(a: string, b: string, t: number): string {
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

/** The app icon's field, and the pause cover's: 15% of the green over the card white. */
export const iconField = (green: string, card: string) => mix(card, green, 0.15);
