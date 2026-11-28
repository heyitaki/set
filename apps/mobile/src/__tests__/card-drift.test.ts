import { EVERY, fallAt, FALLERS, RATIO } from "../ui/CardDrift";

const STEP = 50;
const TEN_MINUTES = 600_000;

/** Whether any part of card `i` can be between the window's top and bottom edges. */
function inView(i: number, time: number, height: number) {
  const h = FALLERS[i].w * RATIO;
  const reach = Math.hypot(FALLERS[i].w, h) / 2;
  const center = fallAt(i, time, height).top + h / 2;
  return center + reach > 0.01 && center - reach < height - 0.01;
}

// SE, 17 Pro, 17 Pro Max, 13-inch iPad.
test.each([667, 874, 956, 1376])("cards enter a %i pt window one at a time", (height) => {
  const entries: number[] = [];
  const counts = new Set<number>();
  let was = FALLERS.map((_, i) => inView(i, 0, height));
  for (let time = 0; time <= TEN_MINUTES; time += STEP) {
    const now = FALLERS.map((_, i) => inView(i, time, height));
    now.forEach((v, i) => v && !was[i] && entries.push(time));
    counts.add(now.filter(Boolean).length);
    was = now;
  }
  expect([...counts].sort()).toEqual([6, 7]);
  const gaps = entries.slice(1).map((t, k) => t - entries[k]);
  expect(gaps.length).toBeGreaterThan(170);
  for (const gap of gaps) expect(Math.abs(gap - EVERY)).toBeLessThanOrEqual(STEP);
});

test("each fall takes its own column, spread across the width, and keeps it while in view", () => {
  const height = 874;
  const columns: number[] = [];
  for (let i = 0; i < FALLERS.length; i++)
    for (let time = STEP; time <= TEN_MINUTES; time += STEP) {
      const { column } = fallAt(i, time, height);
      if (column === fallAt(i, time - STEP, height).column) continue;
      expect(inView(i, time - STEP, height) || inView(i, time, height)).toBe(false);
      columns.push(Math.floor(column * 4));
    }
  // About 20 falls for each of the nine cards.
  expect(columns.length).toBeGreaterThan(170);
  for (const quarter of [0, 1, 2, 3])
    expect(columns.filter((c) => c === quarter).length).toBeGreaterThan(columns.length / 6);
});
