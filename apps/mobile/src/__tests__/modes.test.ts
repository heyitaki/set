import { bestDelta } from "../modes";

const r = (durationMs: number, misses: number) => ({ durationMs, meanMs: null, misses, score: 0 });

test("the personal-best delta breaks a tied time by misses", () => {
  expect(bestDelta("full", r(9000, 0), r(9000, 0))).toBe("Tied with your best");
  expect(bestDelta("full", r(9000, 2), r(9000, 1))).toBe("Just behind your best");
  expect(bestDelta("full", r(9000, 0), r(9000, 1))).toBe("New personal best");
  expect(bestDelta("full", r(10_000, 0), r(9000, 0))).toBe("1.0 s behind your best");
});
