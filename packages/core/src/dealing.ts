import { DECK_SIZE, isSet, thirdCard } from "./cards";
import { rngFromSeed, shuffle, shuffledDeck } from "./rng";

/**
 * Dealing state for full deck, timed trials, and multiplayer (req 4). Plain
 * JSON so the room can persist it. `deck[0]` is the top card.
 */
export interface DealState {
  board: number[];
  deck: number[];
  /** Timed trials: refill the deck the moment it empties (req 8). */
  endless: boolean;
  /** Refills so far; the next one shuffles with `<seed>:refill:<refills + 1>`. */
  refills: number;
  seed: string;
}

/**
 * One change to the board, in order. A take yields `replace` or `remove`,
 * then any auto-deals; stats count the intervals between them (req 32) and
 * replay re-derives the board from them.
 */
export type BoardChange =
  | { kind: "deal"; cards: number[] }
  | { kind: "remove"; taken: number[] }
  | { kind: "replace"; added: number[]; taken: number[] };

export interface DealResult {
  changes: BoardChange[];
  state: DealState;
}

/** Every set on the board as card-id triples, ordered by board position (i < j < k). */
export function setsOn(board: readonly number[]): [number, number, number][] {
  const pos = new Int8Array(DECK_SIZE).fill(-1);
  board.forEach((c, i) => (pos[c] = i));
  const out: [number, number, number][] = [];
  for (let i = 0; i < board.length; i++)
    for (let j = i + 1; j < board.length; j++) {
      const k = pos[thirdCard(board[i], board[j])];
      if (k > j) out.push([board[i], board[j], board[k]]);
    }
  return out;
}

export function hasSet(board: readonly number[]): boolean {
  const pos = new Int8Array(DECK_SIZE).fill(-1);
  board.forEach((c, i) => (pos[c] = i));
  for (let i = 0; i < board.length; i++)
    for (let j = i + 1; j < board.length; j++)
      if (pos[thirdCard(board[i], board[j])] > j) return true;
  return false;
}

/** Full deck and multiplayer end: deck empty and no set left (reqs 7, 22). */
export function isOver(state: DealState): boolean {
  return state.deck.length === 0 && !hasSet(state.board);
}

/** Initial 12 cards plus any auto-deals. */
export function startDeal(seed: string, endless = false): DealResult {
  const deck = shuffledDeck(seed);
  const state: DealState = { board: deck.splice(0, 12), deck, endless, refills: 0, seed };
  const changes: BoardChange[] = [{ kind: "deal", cards: state.board.slice() }];
  autoDeal(state, changes);
  return { changes, state };
}

/**
 * Takes a valid set from the board (req 4). Callers judge claims first; this
 * throws on cards that are not a set on the board.
 */
export function takeSet(prev: DealState, cards: readonly number[]): DealResult {
  const [a, b, c] = cards;
  if (cards.length !== 3 || new Set(cards).size !== 3 || !isSet(a, b, c))
    throw new Error(`not a set: ${cards.join(",")}`);
  const slots = cards.map((x) => prev.board.indexOf(x));
  if (slots.includes(-1)) throw new Error(`not on board: ${cards.join(",")}`);

  const state: DealState = { ...prev, board: prev.board.slice(), deck: prev.deck.slice() };
  const taken = cards.slice();
  const changes: BoardChange[] = [];
  if (prev.board.length === 12 && state.deck.length > 0) {
    const added = state.deck.splice(0, 3);
    slots.forEach((s, i) => (state.board[s] = added[i]));
    changes.push({ added, kind: "replace", taken });
    refillIfEmpty(state);
  } else {
    state.board = state.board.filter((x) => !taken.includes(x));
    changes.push({ kind: "remove", taken });
  }
  autoDeal(state, changes);
  return { changes, state };
}

function autoDeal(state: DealState, changes: BoardChange[]): void {
  while (state.deck.length > 0 && !hasSet(state.board)) {
    const cards = state.deck.splice(0, 3);
    state.board.push(...cards);
    changes.push({ cards, kind: "deal" });
    refillIfEmpty(state);
  }
}

/** Req 8: every card not on the board, ascending, shuffled with `<seed>:refill:<n>`. */
function refillIfEmpty(state: DealState): void {
  if (!state.endless || state.deck.length > 0) return;
  state.refills++;
  const onBoard = new Set(state.board);
  const rest = Array.from({ length: DECK_SIZE }, (_, i) => i).filter((c) => !onBoard.has(c));
  state.deck = shuffle(rest, rngFromSeed(`${state.seed}:refill:${state.refills}`));
}
