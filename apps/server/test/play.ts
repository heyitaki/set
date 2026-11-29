import { exports } from "cloudflare:workers";
import {
  findAllBoard,
  isOver,
  isSetRounds,
  setsOn,
  startDeal,
  takeSet,
  thirdCardRounds,
} from "@set/core";
import { authHeader } from "./tokens";

/** Find-all or daily: every set found, one every `gap` ms. */
export function findAllLog(seed: string, gap = 1000) {
  return setsOn(findAllBoard(seed).board).map((cards, i) => ({ cards, t: gap * (i + 1) }));
}

/** Full deck to the end, or a trial until `stopMs`, taking the first set every `gap` ms. */
export function changingLog(seed: string, gap = 1000, stopMs = Infinity) {
  let { state } = startDeal(seed, stopMs !== Infinity);
  const events: { cards: number[]; t: number }[] = [];
  for (let t = gap; !isOver(state) && t <= stopMs; t += gap) {
    const cards = setsOn(state.board)[0];
    events.push({ cards, t });
    state = takeSet(state, cards).state;
  }
  return events;
}

/** A drill log answering the first `correct` rounds right, one every `gap` ms. */
export function drillLog(seed: string, correct = 20, gap = 1000) {
  if (seed.startsWith("isset:"))
    return isSetRounds(seed).map((r, i) => ({
      answer: i < correct ? r.isSet : !r.isSet,
      round: i,
      t: gap * (i + 1),
    }));
  return thirdCardRounds(seed).map((r, i) => ({
    answer: i < correct ? r.answer : r.options.find((o) => o !== r.answer)!,
    round: i,
    t: gap * (i + 1),
  }));
}

let n = 0;
/** A result submission with a fresh client id; `extra` overrides any field. */
export function result(seed: string, events: unknown[], extra: Record<string, unknown> = {}) {
  return {
    events,
    id: `r${++n}-${Math.random().toString(36).slice(2, 10)}`,
    localDate: "2026-11-20",
    mode: seed.split(":")[0],
    seed,
    startedAt: 1_700_000_000_000,
    ...extra,
  };
}

export const api = (uid: string | null, path: string, method = "GET", body?: unknown) =>
  exports.default.fetch(`http://x${path}`, {
    method,
    headers: uid ? authHeader(uid) : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export const submit = (uid: string, ...results: unknown[]) =>
  api(uid, "/results", "POST", { results });
