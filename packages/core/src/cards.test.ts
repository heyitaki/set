import { describe, expect, test } from "vitest";
import { ALL_SETS, attrsOf, cardId, diffCount, isSet, setMask, thirdCard } from "./cards";

describe("cards", () => {
  test("ids round-trip through attributes", () => {
    for (let id = 0; id < 81; id++) expect(cardId(attrsOf(id))).toBe(id);
    expect(attrsOf(80)).toEqual([2, 2, 2, 2]);
    expect(cardId([1, 0, 2, 1])).toBe(27 + 6 + 1);
  });

  test("isSet matches the brute-force sum test and thirdCard completes it", () => {
    let n = 0;
    for (let a = 0; a < 81; a++)
      for (let b = a + 1; b < 81; b++) for (let c = b + 1; c < 81; c++) if (isSet(a, b, c)) n++;
    expect(n).toBe(1080);
    for (const [a, b, c] of ALL_SETS) {
      expect(isSet(a, b, c)).toBe(true);
      expect(thirdCard(a, b)).toBe(c);
      expect(thirdCard(c, a)).toBe(b);
    }
    expect(isSet(0, 1, 3)).toBe(false);
  });

  test("repeated ids pass the sum test, so callers must check distinctness", () => {
    expect(isSet(50, 50, 50)).toBe(true);
  });

  test("req 2 set type counts over all 1080 sets", () => {
    expect(ALL_SETS).toHaveLength(1080);
    const byPop = [0, 0, 0, 0, 0];
    const byMask = new Array<number>(16).fill(0);
    for (const [a, b] of ALL_SETS) {
      const m = setMask(a, b);
      byMask[m]++;
      byPop[diffCount(m)]++;
    }
    expect(byPop.slice(1)).toEqual([108, 324, 432, 216]);
    expect(byMask[0]).toBe(0);
    for (let m = 1; m <= 15; m++) {
      expect(byMask[m]).toBe({ 1: 27, 2: 54, 3: 108, 4: 216 }[diffCount(m)]);
    }
  });

  test("count is the most significant bit", () => {
    // Differ only in count: ids 0, 27, 54.
    expect(setMask(0, 27)).toBe(8);
    // Differ only in fill: ids 0, 1, 2.
    expect(setMask(0, 1)).toBe(1);
    expect(setMask(0, 40)).toBe(15);
  });
});
