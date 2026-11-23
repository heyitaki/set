import { expect, test } from "vitest";
import { compareResults, type RankedResult } from "./ordering";
import { streak } from "./streak";

test("streak counts consecutive local days ending today or yesterday", () => {
  expect(streak([], "2026-11-23")).toBe(0);
  expect(streak(["2026-11-23"], "2026-11-23")).toBe(1);
  expect(streak(["2026-11-22", "2026-11-21", "2026-11-21"], "2026-11-23")).toBe(2);
  expect(streak(["2026-11-21", "2026-11-20"], "2026-11-23")).toBe(0);
  expect(streak(["2026-11-23", "2026-11-21"], "2026-11-23")).toBe(1);
  // Across a month end, a year end, and a US DST change (2026-11-01).
  expect(streak(["2026-01-01", "2025-12-31", "2025-12-30"], "2026-01-01")).toBe(3);
  expect(streak(["2026-11-02", "2026-11-01", "2026-10-31"], "2026-11-02")).toBe(3);
  expect(streak(["2028-03-01", "2028-02-29", "2028-02-28"], "2028-03-01")).toBe(3);
});

const r = (x: Partial<RankedResult>): RankedResult => ({
  durationMs: 0,
  meanMs: null,
  misses: 0,
  score: 0,
  ...x,
});
const order = (mode: Parameters<typeof compareResults>[0], rows: RankedResult[]) =>
  rows
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => compareResults(mode, a, b))
    .map((x) => x.i);

test("per-mode leaderboard ordering", () => {
  const timed = [
    r({ durationMs: 9000, misses: 0 }),
    r({ durationMs: 8000, misses: 2 }),
    r({ durationMs: 8000, misses: 1, receivedAt: 20 }),
    r({ durationMs: 8000, misses: 1, receivedAt: 10 }),
  ];
  for (const mode of ["full", "findall", "daily"] as const)
    expect(order(mode, timed)).toEqual([3, 2, 1, 0]);
  const trial = [
    r({ misses: 0, score: 10 }),
    r({ misses: 3, score: 12 }),
    r({ misses: 1, score: 12 }),
  ];
  for (const mode of ["trial60", "trial180"] as const)
    expect(order(mode, trial)).toEqual([2, 1, 0]);
  const drill = [
    r({ meanMs: 500, score: 18 }),
    r({ meanMs: 900, score: 19 }),
    r({ meanMs: 800, score: 19 }),
  ];
  for (const mode of ["isset", "third"] as const) expect(order(mode, drill)).toEqual([2, 1, 0]);
});
