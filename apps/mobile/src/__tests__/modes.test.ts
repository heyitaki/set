import { bestDelta, formatClock, plural } from "../modes";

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

test("the in-game clock shows whole seconds, with hours once it runs that long", () => {
  expect(formatClock(0)).toBe("0:00");
  expect(formatClock(65)).toBe("1:05");
  expect(formatClock(3599)).toBe("59:59");
  expect(formatClock(3661)).toBe("1:01:01");
  expect(formatClock(65.9)).toBe("1:05");
});
