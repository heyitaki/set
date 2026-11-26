import type { Shape } from "../themes/shapes";

// Dependency-free so scripts/make-icon.ts can draw the app icon from the same geometry.

// One portrait card at the board's 1:1.55 ratio and 7.2% corner, in a 100 x 80 box.
const CARD_W = 29;
const CARD_H = CARD_W * 1.55;
// Three cards laid out like a found set: one solid symbol each, every shape and ink different,
// so the mark is itself a valid set. The outer two lean out; the middle one sits higher.
const LAYOUT = [
  { ink: 0, cx: 18, cy: 43, rot: -10 },
  { ink: 1, cx: 50, cy: 38, rot: 0 },
  { ink: 2, cx: 82, cy: 43, rot: 10 },
] as const;

/**
 * The Set mark as SVG markup: three cards in the given inks, each with one symbol lying flat as
 * on the board, punched out in `background`.
 */
export function logoSvg(
  inks: readonly [string, string, string],
  shapes: readonly [Shape, Shape, Shape],
  background: string,
  box = "0 0 100 80",
): string {
  const cards = LAYOUT.map(({ ink, cx, cy, rot }) => {
    const [, , vbW, vbH] = shapes[ink].vb.split(" ").map(Number);
    // Shapes are drawn upright in their viewBox; turn them flat, 24 wide.
    const k = 24 / vbH;
    return (
      `<g transform="translate(${cx} ${cy}) rotate(${rot})">` +
      `<rect x="${-CARD_W / 2}" y="${-CARD_H / 2}" width="${CARD_W}" height="${CARD_H}" ` +
      `rx="${CARD_H * 0.072}" fill="${inks[ink]}"/>` +
      `<path d="${shapes[ink].d}" fill="${background}" ` +
      `transform="rotate(90) scale(${k}) translate(${-vbW / 2} ${-vbH / 2})"/></g>`
    );
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${cards}</svg>`;
}
