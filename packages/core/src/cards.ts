/** Card attributes `[count, shape, color, fill]`, each 0-2 (req 1). */
export type Attrs = [number, number, number, number];

export const DECK_SIZE = 81;

export function attrsOf(id: number): Attrs {
  return [Math.floor(id / 27) % 3, Math.floor(id / 9) % 3, Math.floor(id / 3) % 3, id % 3];
}

export function cardId([count, shape, color, fill]: Attrs): number {
  return 27 * count + 9 * shape + 3 * color + fill;
}

/** Popcount of a set type mask: how many attributes differ (1-4). */
export function diffCount(mask: number): number {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
}

/**
 * Pure sum test: every attribute sum divisible by 3. Repeats such as
 * `[50, 50, 50]` pass it, so callers that accept claims must also require
 * three distinct ids (req 6).
 */
export function isSet(a: number, b: number, c: number): boolean {
  const A = attrsOf(a);
  const B = attrsOf(b);
  const C = attrsOf(c);
  return A.every((x, i) => (x + B[i] + C[i]) % 3 === 0);
}

/**
 * Set type (req 2): bit per all-different attribute, count as bit 8 down to
 * fill as bit 1. Only meaningful for a valid set, where an attribute is
 * either all-same or all-different.
 */
export function setMask(a: number, b: number): number {
  const A = attrsOf(a);
  const B = attrsOf(b);
  let mask = 0;
  for (let i = 0; i < 4; i++) if (A[i] !== B[i]) mask |= 1 << (3 - i);
  return mask;
}

/** The unique card completing a set with `a` and `b`. */
export function thirdCard(a: number, b: number): number {
  const A = attrsOf(a);
  const B = attrsOf(b);
  return cardId(A.map((x, i) => (6 - x - B[i]) % 3) as Attrs);
}

/** All 1080 sets as ascending id triples. */
export const ALL_SETS: readonly (readonly [number, number, number])[] = (() => {
  const out: [number, number, number][] = [];
  for (let a = 0; a < DECK_SIZE; a++)
    for (let b = a + 1; b < DECK_SIZE; b++) {
      const c = thirdCard(a, b);
      if (c > b) out.push([a, b, c]);
    }
  return out;
})();
