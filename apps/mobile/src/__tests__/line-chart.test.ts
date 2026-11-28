import { niceTicks } from "../components/LineChart";

const TIMES = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].map((s) => s * 1000);
const SETS = [1, 2, 5, 10, 20, 50];
const SHARES = [0.05, 0.1, 0.2, 0.25, 0.5];

test("ticks cover the range at round values", () => {
  expect(niceTicks(3, 11, SETS)).toEqual([0, 5, 10, 15]);
  expect(niceTicks(0.15, 0.3, SHARES)).toEqual([0.15, 0.2, 0.25, 0.3]);
  expect(niceTicks(-3, 12, SETS)).toEqual([-5, 0, 5, 10, 15]);
});

test("a range past the last step stays at a few ticks", () => {
  expect(niceTicks(120_000, 21_600_000, TIMES)).toEqual([0, 9_600_000, 19_200_000, 28_800_000]);
});

test("a flat or narrow range gets ticks around it, inside the possible values", () => {
  expect(niceTicks(200_000, 200_000, TIMES)).toEqual([180_000, 195_000, 210_000, 225_000]);
  expect(niceTicks(0, 0, SETS)).toEqual([0, 1, 2]);
  expect(niceTicks(1, 1, SHARES, 1)).toEqual([0.9, 0.95, 1]);
  expect(niceTicks(0, 0, SHARES, 1)).toEqual([0, 0.05, 0.1]);
  expect(niceTicks(11, 12, SETS)).toEqual([11, 12, 13]);
  expect(niceTicks(0.95, 1, SHARES, 1)).toEqual([0.9, 0.95, 1]);
});

test.each([
  [TIMES, Infinity, 1000],
  [SETS, Infinity, 1],
  [SHARES, 1, 0.01],
])("every range has three to five ticks that cover it", (steps, max, unit) => {
  for (let lo = 0; lo <= 100; lo += 7)
    for (let hi = lo; hi <= 100; hi += 3) {
      const [a, b] = [lo * unit, hi * unit];
      const ticks = niceTicks(a, b, steps, max);
      expect(ticks.length).toBeGreaterThanOrEqual(3);
      expect(ticks.length).toBeLessThanOrEqual(5);
      expect(ticks[0]).toBeLessThanOrEqual(a + 1e-9);
      expect(ticks[0]).toBeGreaterThanOrEqual(0);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(b - 1e-9);
      expect(ticks.at(-1)).toBeLessThanOrEqual(max);
    }
});
