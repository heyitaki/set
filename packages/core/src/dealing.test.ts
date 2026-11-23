import { describe, expect, test } from "vitest";
import { isSet } from "./cards";
import {
  type BoardChange,
  type DealState,
  hasSet,
  isOver,
  setsOn,
  startDeal,
  takeSet,
} from "./dealing";
import { rngFromSeed, shuffle } from "./rng";

// Cards whose attributes are all 0 or 1: 16 cards with no set among them.
const CAP = Array.from({ length: 81 }, (_, i) => i).filter((id) =>
  [Math.floor(id / 27), Math.floor(id / 9), Math.floor(id / 3), id].every((x) => x % 3 !== 2),
);
const TOP_SET = [78, 79, 80]; // [2,2,2,0..2]

const added = (changes: BoardChange[]) =>
  changes.flatMap((c) => (c.kind === "deal" ? c.cards : c.kind === "replace" ? c.added : []));

const state = (board: number[], deck: number[]): DealState => ({
  board,
  deck,
  endless: false,
  refills: 0,
  seed: "fixture",
});

describe("setsOn", () => {
  test("matches brute force in board order", () => {
    const board = shuffle(
      Array.from({ length: 81 }, (_, i) => i),
      rngFromSeed("sets"),
    ).slice(0, 18);
    const brute: number[][] = [];
    for (let i = 0; i < 18; i++)
      for (let j = i + 1; j < 18; j++)
        for (let k = j + 1; k < 18; k++)
          if (isSet(board[i], board[j], board[k])) brute.push([board[i], board[j], board[k]]);
    expect(setsOn(board)).toEqual(brute);
    expect(hasSet(board)).toBe(brute.length > 0);
    expect(CAP).toHaveLength(16);
    expect(hasSet(CAP)).toBe(false);
  });
});

describe("full deck dealing", () => {
  test("1000 greedy games: board never above 21, every card dealt once, end reached", () => {
    const takeFrom: Record<number, number> = {};
    const boardLeft: Record<number, number> = {};
    let maxBoard = 0;
    for (let g = 0; g < 1000; g++) {
      let { changes, state: s } = startDeal(`sim:${g}`);
      const dealt = added(changes);
      for (;;) {
        maxBoard = Math.max(maxBoard, s.board.length);
        expect(s.board.length).toBeLessThanOrEqual(21);
        const sets = setsOn(s.board);
        if (!sets.length) break;
        takeFrom[s.board.length] = (takeFrom[s.board.length] ?? 0) + 1;
        ({ changes, state: s } = takeSet(s, sets[0]));
        dealt.push(...added(changes));
      }
      expect(isOver(s)).toBe(true);
      boardLeft[s.board.length] = (boardLeft[s.board.length] ?? 0) + 1;
      expect(new Set(dealt).size).toBe(81);
      expect(dealt).toHaveLength(81);
    }
    // Same counts as the reference run in the spec's verification appendix (verify/core.mjs).
    expect(maxBoard).toBe(18);
    expect(takeFrom).toEqual({ 3: 19, 6: 19, 9: 492, 12: 22454, 15: 1454, 18: 22 });
    expect(boardLeft).toEqual({ 0: 19, 6: 473, 9: 439, 12: 68, 15: 1 });
  });

  test("12-card take with deck left replaces in the same slots", () => {
    const board = [
      CAP[0],
      TOP_SET[0],
      ...CAP.slice(1, 5),
      TOP_SET[1],
      ...CAP.slice(5, 9),
      TOP_SET[2],
    ];
    const { changes, state: s } = takeSet(state(board, [72, 73, 74, 60, 61, 62]), TOP_SET);
    expect(changes).toEqual([{ added: [72, 73, 74], kind: "replace", taken: TOP_SET }]);
    expect(s.board).toEqual([CAP[0], 72, ...CAP.slice(1, 5), 73, ...CAP.slice(5, 9), 74]);
    expect(s.deck).toEqual([60, 61, 62]);
  });

  test("15-card take with deck left compacts without dealing", () => {
    const board = Array.from({ length: 15 }, (_, i) => i);
    const deck = [40, 41, 42];
    const { changes, state: s } = takeSet(state(board, deck), [6, 7, 8]);
    expect(changes).toEqual([{ kind: "remove", taken: [6, 7, 8] }]);
    expect(s.board).toEqual([0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13, 14]);
    expect(s.deck).toEqual(deck);
  });

  test("15-card take leaving no set auto-deals 3", () => {
    const board = [...CAP.slice(0, 6), ...TOP_SET, ...CAP.slice(6, 12)];
    const { changes, state: s } = takeSet(state(board, [0, 1, 2, 40, 41, 42]), TOP_SET);
    expect(changes).toEqual([
      { kind: "remove", taken: TOP_SET },
      { cards: [0, 1, 2], kind: "deal" },
    ]);
    expect(s.board).toEqual([...CAP.slice(0, 12), 0, 1, 2]);
    expect(s.deck).toEqual([40, 41, 42]);
  });

  test.each([12, 15])("deck exhausted with %i left after the take: compact and end", (left) => {
    const board = [...CAP.slice(0, 2), ...TOP_SET, ...CAP.slice(2, left)];
    const { changes, state: s } = takeSet(state(board, []), TOP_SET);
    expect(changes).toEqual([{ kind: "remove", taken: TOP_SET }]);
    expect(s.board).toEqual(CAP.slice(0, left));
    expect(isOver(s)).toBe(true);
  });

  test("12-card take with empty deck compacts", () => {
    const board = [...CAP.slice(0, 9), ...TOP_SET];
    const { state: s } = takeSet(state(board, []), TOP_SET);
    expect(s.board).toEqual(CAP.slice(0, 9));
  });

  test("does not mutate the input state", () => {
    const s0 = startDeal("pure").state;
    const snapshot = JSON.parse(JSON.stringify(s0)) as DealState;
    takeSet(s0, setsOn(s0.board)[0]);
    expect(s0).toEqual(snapshot);
  });

  test("rejects cards that are not a set on the board", () => {
    const s0 = state(
      Array.from({ length: 12 }, (_, i) => i),
      [],
    );
    expect(() => takeSet(s0, [0, 1, 3])).toThrow("not a set");
    expect(() => takeSet(s0, [50, 50, 50])).toThrow("not a set");
    expect(() => takeSet(s0, [78, 79, 80])).toThrow("not on board");
  });
});

describe("timed-trial refill", () => {
  test("past three refills: never stalls, never deals a card already on the board", () => {
    for (let g = 0; g < 50; g++) {
      const seed = `trial60:${g}`;
      let s = startDeal(seed, true).state;
      let takes = 0;
      while (s.refills < 4) {
        expect(s.deck.length).toBeGreaterThan(0);
        expect(new Set(s.board).size).toBe(s.board.length);
        const sets = setsOn(s.board);
        expect(sets.length).toBeGreaterThan(0);
        // Taken cards go back into the next refill, so only the cards that stay may not be dealt again.
        const kept = s.board.filter((c) => !sets[0].includes(c));
        const next = takeSet(s, sets[0]);
        s = next.state;
        for (const c of added(next.changes)) expect(kept).not.toContain(c);
        expect(s.board.length).toBeLessThanOrEqual(21);
        takes++;
      }
      expect(takes).toBeGreaterThan(30);
    }
  });

  test("refill deck is every card off the board shuffled with <seed>:refill:<n>", () => {
    const board = [0, 1, 2, ...TOP_SET, 30, 31, 32, 33, 34, 35];
    const s0: DealState = {
      board,
      deck: [50, 51, 52],
      endless: true,
      refills: 1,
      seed: "trial180:x",
    };
    const { state: s } = takeSet(s0, [0, 1, 2]);
    expect(s.board).toEqual([50, 51, 52, ...TOP_SET, 30, 31, 32, 33, 34, 35]);
    expect(s.refills).toBe(2);
    const rest = Array.from({ length: 81 }, (_, i) => i).filter((c) => !s.board.includes(c));
    expect(s.deck).toEqual(shuffle(rest, rngFromSeed("trial180:x:refill:2")));
  });
});
