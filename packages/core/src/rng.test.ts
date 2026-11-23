import { expect, test } from "vitest";
import { rngFromSeed, shuffle, shuffledDeck } from "./rng";

test("golden vector for seed 'golden'", () => {
  expect(shuffledDeck("golden").slice(0, 12)).toEqual([
    50, 69, 11, 74, 7, 33, 35, 23, 80, 18, 26, 41,
  ]);
});

test("shuffle is a deterministic permutation", () => {
  const deck = shuffledDeck("x");
  expect([...deck].sort((a, b) => a - b)).toEqual(Array.from({ length: 81 }, (_, i) => i));
  expect(shuffledDeck("x")).toEqual(deck);
  expect(shuffledDeck("y")).not.toEqual(deck);
});

test("rng outputs are in [0, 1) and shuffle does not mutate input", () => {
  const r = rngFromSeed("range");
  for (let i = 0; i < 10000; i++) {
    const x = r();
    expect(x >= 0 && x < 1).toBe(true);
  }
  const input = [1, 2, 3];
  shuffle(input, rngFromSeed("m"));
  expect(input).toEqual([1, 2, 3]);
});
