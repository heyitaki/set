import { bestDelta, plural } from "../modes";

const r = (durationMs: number, misses: number) => ({ durationMs, meanMs: null, misses, score: 0 });

test("the personal-best delta breaks a tied time by misses", () => {
  expect(bestDelta("full", r(9000, 0), r(9000, 0))).toBe("Tied with your best");
  expect(bestDelta("full", r(9000, 2), r(9000, 1))).toBe("Just behind your best");
  expect(bestDelta("full", r(9000, 0), r(9000, 1))).toBe("New personal best");
  expect(bestDelta("full", r(10_000, 0), r(9000, 0))).toBe("1.0 s behind your best");
});

test("plural puts the noun in the right number", () => {
  expect(plural(1, "set")).toBe("1 set");
  expect(plural(0, "set")).toBe("0 sets");
  expect(plural(2, "miss", "misses")).toBe("2 misses");
  expect(plural(1, "miss", "misses")).toBe("1 miss");
});
