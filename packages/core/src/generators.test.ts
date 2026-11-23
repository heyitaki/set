import { describe, expect, test } from "vitest";
import { attrsOf, isSet, setMask } from "./cards";
import { setsOn } from "./dealing";
import { DRILL_ROUNDS, findAllBoard, isSetRounds, thirdCardRounds } from "./generators";
import { CODE_ALPHABET } from "./seeds";

/** Deterministic valid seed random part for index i. */
function code(i: number): string {
  let s = "";
  for (let n = i; s.length < 12; n = Math.floor(n / 31)) s += CODE_ALPHABET[n % 31];
  return s;
}

const attrDiff = (a: number, b: number) => attrsOf(a).filter((x, i) => x !== attrsOf(b)[i]).length;

describe("find-all generator", () => {
  test("every k times every mask (and no mask): exact k, enough target sets, under 50 ms", () => {
    for (const mask of [undefined, ...Array.from({ length: 15 }, (_, i) => i + 1)]) {
      const seen = new Set<number>();
      for (let i = 0; seen.size < 3; i++) {
        expect(i, `mask ${mask} never produced every k`).toBeLessThan(200);
        const seed = `findall:${code(i)}${mask === undefined ? "" : `:m${mask}`}`;
        const t0 = Date.now();
        const { board, k } = findAllBoard(seed);
        const ms = Date.now() - t0;
        expect(ms, seed).toBeLessThan(50);
        expect([4, 5, 6]).toContain(k);
        expect(new Set(board).size).toBe(12);
        const sets = setsOn(board);
        expect(sets).toHaveLength(k);
        if (mask !== undefined)
          expect(sets.filter(([a, b]) => setMask(a, b) === mask).length).toBeGreaterThanOrEqual(
            Math.ceil(k / 2),
          );
        seen.add(k);
      }
    }
  });

  test("same seed gives the same board; daily seeds work", () => {
    expect(findAllBoard("findall:ABCDEFGHJKMN:m1")).toEqual(
      findAllBoard("findall:ABCDEFGHJKMN:m1"),
    );
    expect(findAllBoard("daily:2026-11-24")).toEqual(findAllBoard("daily:2026-11-24"));
    expect(findAllBoard("daily:2026-11-24")).not.toEqual(findAllBoard("daily:2026-11-25"));
  });
});

describe("is-it-a-set rounds", () => {
  test("seeded, 20 rounds, true rounds are sets, false rounds are 3 distinct non-sets", () => {
    let trues = 0;
    for (let i = 0; i < 50; i++) {
      const seed = `isset:${code(i)}`;
      const rounds = isSetRounds(seed);
      expect(rounds).toEqual(isSetRounds(seed));
      expect(rounds).toHaveLength(DRILL_ROUNDS);
      for (const { cards, isSet: truth } of rounds) {
        expect(new Set(cards).size).toBe(3);
        expect(isSet(...cards)).toBe(truth);
        if (truth) trues++;
      }
    }
    // 1000 fair coin flips: far inside 400-600.
    expect(trues).toBeGreaterThan(400);
    expect(trues).toBeLessThan(600);
    expect(isSetRounds("isset:AAAAAAAAAAAA")).not.toEqual(isSetRounds("isset:AAAAAAAAAAAB"));
  });
});

describe("third-card rounds", () => {
  test("one correct option, distractors 1-2 attributes away and never a shown card", () => {
    for (const mask of [undefined, ...Array.from({ length: 15 }, (_, i) => i + 1)]) {
      const seed = `third:${code(mask ?? 0)}${mask === undefined ? "" : `:m${mask}`}`;
      const rounds = thirdCardRounds(seed);
      expect(rounds).toEqual(thirdCardRounds(seed));
      expect(rounds).toHaveLength(DRILL_ROUNDS);
      for (const { answer, options, shown } of rounds) {
        expect(isSet(shown[0], shown[1], answer)).toBe(true);
        expect(new Set([...shown, answer]).size).toBe(3);
        if (mask !== undefined) expect(setMask(shown[0], shown[1])).toBe(mask);
        expect(options).toHaveLength(6);
        expect(new Set(options).size).toBe(6);
        expect(options.filter((o) => isSet(shown[0], shown[1], o))).toEqual([answer]);
        for (const d of options.filter((o) => o !== answer)) {
          expect(shown).not.toContain(d);
          expect([1, 2]).toContain(attrDiff(d, answer));
        }
      }
    }
  });

  test("options are shuffled", () => {
    const positions = new Set(
      thirdCardRounds("third:ABCDEFGHJKMN").map((r) => r.options.indexOf(r.answer)),
    );
    expect(positions.size).toBeGreaterThan(1);
  });
});
