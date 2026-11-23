import { describe, expect, test } from "vitest";
import { setMask } from "./cards";
import { setsOn } from "./dealing";
import { findAllBoard } from "./generators";
import {
  addBoardOpportunities,
  addFixedBoardOpportunities,
  addTake,
  emptyTypeStats,
  weaknessProfile,
} from "./weakness";

describe("opportunities", () => {
  test("changing board counts each type present once, fixed board counts each set", () => {
    const board = findAllBoard("findall:ABCDEFGHJKMN").board;
    const masks = setsOn(board).map(([a, b]) => setMask(a, b));
    const changing = emptyTypeStats();
    addBoardOpportunities(changing, board);
    const fixed = emptyTypeStats();
    addFixedBoardOpportunities(fixed, board);
    for (let m = 1; m < 16; m++) {
      const n = masks.filter((x) => x === m).length;
      expect(fixed[m].opportunities).toBe(n);
      expect(changing[m].opportunities).toBe(n > 0 ? 1 : 0);
    }
  });

  test("two same-type sets on a changing board are one opportunity", () => {
    // [0,1,2] and [3,4,5] are both fill-only (mask 1).
    const stats = emptyTypeStats();
    addBoardOpportunities(stats, [0, 1, 2, 3, 4, 5]);
    expect(stats[1].opportunities).toBe(1);
  });
});

/** Stats where each listed mask has `opps` opportunities and `takes` takes of 1000 ms each. */
function fixture(rows: [mask: number, opps: number, takes: number][]) {
  const stats = emptyTypeStats();
  for (const [m, opps, takes] of rows) {
    stats[m].opportunities = opps;
    for (let i = 0; i < takes; i++) addTake(stats, m, 1000);
  }
  return stats;
}

describe("weaknessProfile", () => {
  test("flags types at most 0.8 times the overall rate with 30 or more opportunities", () => {
    // Overall: 140 takes / 200 opportunities = 0.7; threshold 0.56.
    const p = weaknessProfile(
      fixture([
        [15, 100, 100], // rate 1.0
        [1, 50, 28], // rate 0.56, exactly at the threshold
        [2, 30, 12], // rate 0.4
        [4, 20, 0], // rate 0, too few opportunities
      ]),
    );
    expect(p.overallRate).toBeCloseTo(0.7);
    expect(p.rows.filter((r) => r.flagged).map((r) => r.mask)).toEqual([1, 2]);
    expect(p.practice).toEqual([2, 1]);
    expect(p.rows[0]).toMatchObject({ mask: 1, meanMs: 1000, opportunities: 50, takes: 28 });
    expect(p.rows[2]).toMatchObject({ flagged: false, mask: 3, meanMs: null, rate: null });
  });

  test("just above the threshold is not flagged; practice holds at most two, lowest rate first", () => {
    // Overall 0.5 over 400 opportunities; threshold 0.4.
    const p = weaknessProfile(
      fixture([
        [15, 160, 140],
        [1, 60, 25], // 0.4167, not flagged
        [2, 60, 12], // 0.2
        [3, 60, 18], // 0.3
        [5, 60, 5], // 0.0833
      ]),
    );
    expect(p.overallRate).toBe(0.5);
    expect(p.rows[0].flagged).toBe(false);
    expect(p.practice).toEqual([5, 2]);
  });

  test("empty stats flag nothing", () => {
    const p = weaknessProfile(emptyTypeStats());
    expect(p.overallRate).toBeNull();
    expect(p.practice).toEqual([]);
    expect(p.rows).toHaveLength(15);
  });
});
