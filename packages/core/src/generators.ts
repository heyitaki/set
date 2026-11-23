import { ALL_SETS, attrsOf, DECK_SIZE, setMask, thirdCard } from "./cards";
import { setsOn } from "./dealing";
import { type Rng, rngFromSeed, shuffle } from "./rng";
import { parseSeed } from "./seeds";

/** Rounds per drill (reqs 10, 11). */
export const DRILL_ROUNDS = 20;

const SETS_BY_MASK: (readonly (readonly [number, number, number])[])[] = Array.from(
  { length: 16 },
  (_, m) => ALL_SETS.filter(([a, b]) => setMask(a, b) === m),
);

const ALL_IDS = Array.from({ length: DECK_SIZE }, (_, i) => i);

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length)];
}

function targetMaskOf(seed: string): number | undefined {
  return parseSeed(seed)?.targetMask;
}

export interface FindAllBoard {
  board: number[];
  /** Number of sets on the board (4-6). */
  k: number;
}

/**
 * Find-all and daily board (req 5): 12 distinct cards with exactly k sets, k
 * drawn first from the seed's PRNG. With the seed's `:m<mask>`, each attempt
 * plants `ceil(k/2)` disjoint sets of that type before filling, since pure
 * rejection sampling is far too slow for single-attribute masks.
 */
export function findAllBoard(seed: string): FindAllBoard {
  const rng = rngFromSeed(seed);
  const k = 4 + Math.floor(rng() * 3);
  const mask = targetMaskOf(seed);
  const need = mask === undefined ? 0 : Math.ceil(k / 2);
  for (;;) {
    let board: number[];
    if (mask === undefined) {
      board = shuffle(ALL_IDS, rng).slice(0, 12);
    } else {
      const placed = new Set<number>();
      for (let guard = 0; placed.size < need * 3 && guard < 50; guard++) {
        const s = pick(SETS_BY_MASK[mask], rng);
        if (!s.some((c) => placed.has(c))) s.forEach((c) => placed.add(c));
      }
      if (placed.size < need * 3) continue;
      const rest = shuffle(
        ALL_IDS.filter((c) => !placed.has(c)),
        rng,
      );
      // Shuffle so the planted sets do not always sit in the first slots.
      board = shuffle([...placed, ...rest.slice(0, 12 - placed.size)], rng);
    }
    const sets = setsOn(board);
    if (sets.length !== k) continue;
    if (mask !== undefined && sets.filter(([a, b]) => setMask(a, b) === mask).length < need)
      continue;
    return { board, k };
  }
}

export interface IsSetRound {
  cards: [number, number, number];
  isSet: boolean;
}

/** Is-it-a-set drill (req 10): each round is a true set with probability 0.5. */
export function isSetRounds(seed: string): IsSetRound[] {
  const rng = rngFromSeed(seed);
  return Array.from({ length: DRILL_ROUNDS }, () => {
    if (rng() < 0.5) {
      return { cards: shuffle(pick(ALL_SETS, rng), rng) as [number, number, number], isSet: true };
    }
    const a = Math.floor(rng() * DECK_SIZE);
    let b = a;
    while (b === a) b = Math.floor(rng() * DECK_SIZE);
    const third = thirdCard(a, b);
    let c = a;
    while (c === a || c === b || c === third) c = Math.floor(rng() * DECK_SIZE);
    return { cards: [a, b, c], isSet: false };
  });
}

export interface ThirdCardRound {
  answer: number;
  /** 6 shuffled options, exactly one of them `answer`. */
  options: number[];
  shown: [number, number];
}

function attrDiff(a: number, b: number): number {
  const A = attrsOf(a);
  const B = attrsOf(b);
  return A.filter((x, i) => x !== B[i]).length;
}

/**
 * Third-card drill (req 11). With the seed's `:m<mask>`, every round's
 * completed set has that type (req 13). Distractors are 5 distinct cards,
 * neither shown card, each 1 or 2 attributes away from the answer.
 */
export function thirdCardRounds(seed: string): ThirdCardRound[] {
  const rng = rngFromSeed(seed);
  const mask = targetMaskOf(seed);
  const pool = mask === undefined ? ALL_SETS : SETS_BY_MASK[mask];
  return Array.from({ length: DRILL_ROUNDS }, () => {
    const [a, b, answer] = shuffle(pick(pool, rng), rng);
    const near = ALL_IDS.filter((c) => c !== a && c !== b && [1, 2].includes(attrDiff(c, answer)));
    const options = shuffle([answer, ...shuffle(near, rng).slice(0, 5)], rng);
    return { answer, options, shown: [a, b] };
  });
}
