import { expect, test } from "vitest";
import { DECK_SIZE } from "./index";

test("deck has 81 cards", () => {
  expect(DECK_SIZE).toBe(81);
});
