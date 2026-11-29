import { describe, expect, test } from "vitest";
import { isSet, setMask } from "./cards";
import { type DealState, isOver, setsOn, startDeal, takeSet } from "./dealing";
import { DRILL_ROUNDS, findAllBoard, isSetRounds, thirdCardRounds } from "./generators";
import {
  type BoardEvent,
  type DrillEvent,
  humanPace,
  MIN_RANKED_MS_PER_ANSWER,
  MIN_RANKED_MS_PER_SET,
  replay,
  type ReplayOutcome,
} from "./replay";
import { MODES } from "./seeds";

const seed = (mode: string, n = 0, mask?: number) =>
  `${mode}:ABCDEFGHJK${"MNPQRSTUVWXYZ"[n % 13]}${"23456789"[Math.floor(n / 13) % 8]}` +
  (mask === undefined ? "" : `:m${mask}`);

const reason = (o: ReplayOutcome) => (o.ok ? "accepted" : o.reason);

/** A genuine full-deck or trial log: take the first set every `gap` ms until `stop`. */
function changingLog(
  s: string,
  endless: boolean,
  gap = 500,
  stop: (t: number, st: DealState) => boolean = () => false,
) {
  let { state } = startDeal(s, endless);
  const events: BoardEvent[] = [];
  let t = 0;
  while (!isOver(state)) {
    t += gap;
    if (stop(t, state)) break;
    const cards = setsOn(state.board)[0];
    events.push({ cards, t });
    state = takeSet(state, cards).state;
  }
  return { events, state };
}

/** A card triple on the board that is not a set. */
function wrongOn(board: readonly number[]): number[] {
  for (let i = 2; i < board.length; i++)
    if (!isSet(board[0], board[1], board[i])) return [board[0], board[1], board[i]];
  throw new Error("no wrong triple");
}

describe("full deck", () => {
  test("accepts genuine logs and derives the result", () => {
    for (let n = 0; n < 20; n++) {
      const s = seed("full", n);
      const { events } = changingLog(s, false);
      const out = replay("full", s, events);
      expect(reason(out)).toBe("accepted");
      if (!out.ok) continue;
      const last = events[events.length - 1].t;
      expect(out.result).toMatchObject({ durationMs: last, meanMs: null, misses: 0, score: last });
      const takes = out.result.typeStats.reduce((a, x) => a + x.takes, 0);
      expect(takes).toBe(events.length);
      expect(out.result.typeStats.reduce((a, x) => a + x.totalMs, 0)).toBe(500 * events.length);
      expect(out.result.typeStats.reduce((a, x) => a + x.opportunities, 0)).toBeGreaterThan(0);
    }
  });

  test("a wrong claim is a miss, and the next claim 3000 ms later is fine", () => {
    const s = seed("full");
    const { events } = changingLog(s, false);
    const board = startDeal(s).state.board;
    const log = [
      { cards: wrongOn(board), t: 500 },
      ...events.map((e) => ({ ...e, t: e.t + 3000 })),
    ];
    const out = replay("full", s, log);
    expect(reason(out)).toBe("accepted");
    expect(out.ok && out.result.misses).toBe(1);
  });

  test("a rejected log keeps the type stats counted before the rejection", () => {
    const s = seed("full");
    const { events } = changingLog(s, false);
    const out = replay("full", s, events.slice(0, 5));
    expect(reason(out)).toContain("does not reach the end");
    if (out.ok) return;
    expect(out.typeStats.reduce((a, x) => a + x.takes, 0)).toBe(5);
    expect(out.typeStats.reduce((a, x) => a + x.opportunities, 0)).toBeGreaterThan(0);
  });

  test("rejects each rule of req 6", () => {
    const s = seed("full");
    const { events } = changingLog(s, false);
    const { state } = startDeal(s);
    const with0 = (e: Partial<BoardEvent>) => [{ ...events[0], ...e }, ...events.slice(1)];
    const cases: [string, unknown][] = [
      ["events is not an array", { events }],
      ["bad t", with0({ t: -1 })],
      ["bad t", with0({ t: 500.5 })],
      ["t decreases", [events[0], { ...events[1], t: events[0].t - 1 }, ...events.slice(2)]],
      ["3 distinct ids", with0({ cards: [50, 50, 50] })],
      ["3 distinct ids", with0({ cards: [1, 2] })],
      ["3 distinct ids", with0({ cards: [1, 2, 81] })],
      ["not on the board", with0({ cards: [state.board[0], state.board[1], state.deck[0]] })],
      [
        "not on the board",
        [events[0], events[0], ...events.slice(1)].map((e, i) => ({ ...e, t: 500 * (i + 1) })),
      ],
      ["under 400 ms", with0({ t: 399 })],
      ["under 400 ms", [events[0], { ...events[1], t: events[0].t + 399 }, ...events.slice(2)]],
      [
        "inside lockout",
        [
          { cards: wrongOn(state.board), t: 100 },
          { ...events[0], t: 3099 },
        ],
      ],
      [
        "inside lockout",
        [
          { cards: wrongOn(state.board), t: 100 },
          { cards: wrongOn(state.board), t: 3099 },
        ],
      ],
      ["does not reach the end", events.slice(0, -1)],
      [
        "after the game ended",
        [...events, { cards: [0, 1, 2], t: events[events.length - 1].t + 500 }],
      ],
    ];
    for (const [rule, log] of cases) expect(reason(replay("full", s, log))).toContain(rule);
  });
});

describe("timed trials", () => {
  test("accepts a trial past three refills; duration is the trial length", () => {
    const s = seed("trial180");
    let maxRefills = 0;
    const { events } = changingLog(s, true, 400, (t, st) => {
      maxRefills = Math.max(maxRefills, st.refills);
      return t > 180_000;
    });
    expect(maxRefills).toBeGreaterThanOrEqual(3);
    const out = replay("trial180", s, events);
    expect(reason(out)).toBe("accepted");
    expect(out.ok && out.result).toMatchObject({
      durationMs: 180_000,
      misses: 0,
      score: events.length,
    });
  });

  test("an event at the trial length is fine, past it is rejected", () => {
    const s = seed("trial60");
    const { events } = changingLog(s, true, 500, (t) => t > 60_000);
    expect(events[events.length - 1].t).toBe(60_000);
    expect(reason(replay("trial60", s, events))).toBe("accepted");
    const late = [...events.slice(0, -1), { ...events[events.length - 1], t: 60_001 }];
    expect(reason(replay("trial60", s, late))).toContain("past the trial length");
  });

  test("an empty trial scores 0", () => {
    const out = replay("trial60", seed("trial60"), []);
    expect(out.ok && out.result).toMatchObject({ durationMs: 60_000, score: 0 });
  });
});

function findAllLog(s: string, gap = 1000): BoardEvent[] {
  const { board } = findAllBoard(s);
  return setsOn(board).map((cards, i) => ({ cards, t: gap * (i + 1) }));
}

describe("find-all and daily", () => {
  test.each(["findall", "daily"])("accepts a genuine %s log", (mode) => {
    const s = mode === "daily" ? "daily:2026-11-23" : seed("findall", 3, 1);
    const log = findAllLog(s);
    const out = replay(mode, s, log);
    expect(reason(out)).toBe("accepted");
    if (!out.ok) return;
    const last = log[log.length - 1].t;
    expect(out.result).toMatchObject({ durationMs: last, misses: 0, score: last });
    const { board, k } = findAllBoard(s);
    expect(out.result.typeStats.reduce((a, x) => a + x.opportunities, 0)).toBe(k);
    expect(out.result.typeStats.reduce((a, x) => a + x.takes, 0)).toBe(k);
    expect(out.result.typeStats.reduce((a, x) => a + x.totalMs, 0)).toBe(last);
    for (const [a, b] of setsOn(board))
      expect(out.result.typeStats[setMask(a, b)].takes).toBeGreaterThan(0);
  });

  test("a re-claim is legal, not a miss, and not a take", () => {
    const s = seed("findall", 4);
    const log = findAllLog(s);
    const reclaim = [log[0], { cards: log[0].cards.slice().reverse(), t: 1100 }, ...log.slice(1)];
    const out = replay("findall", s, reclaim);
    expect(reason(out)).toBe("accepted");
    expect(out.ok && out.result.misses).toBe(0);
    expect(out.ok && out.result.typeStats.reduce((a, x) => a + x.takes, 0)).toBe(log.length);
  });

  test("rejects an incomplete log, an event after the last find, and off-board cards", () => {
    const s = seed("findall", 5);
    const log = findAllLog(s);
    const { board } = findAllBoard(s);
    const off = Array.from({ length: 81 }, (_, c) => c).find((c) => !board.includes(c))!;
    expect(reason(replay("findall", s, log.slice(0, -1)))).toContain(`found ${log.length - 1} of`);
    expect(reason(replay("findall", s, []))).toContain("found 0 of");
    expect(reason(replay("findall", s, [...log, { ...log[0], t: 99_999 }]))).toContain(
      "after every set",
    );
    expect(
      reason(replay("findall", s, [{ cards: [board[0], board[1], off], t: 500 }, ...log])),
    ).toContain("not on the board");
    expect(reason(replay("findall", s, [{ cards: wrongOn(board), t: 500 }, ...log]))).toContain(
      "inside lockout",
    );
    expect(reason(replay("findall", s, [{ ...log[0], t: 300 }, ...log.slice(1)]))).toContain(
      "under 400 ms",
    );
  });
});

describe("drills", () => {
  test("accepts a genuine is-it-a-set log with per-type accuracy on true sets", () => {
    const s = seed("isset");
    const rounds = isSetRounds(s);
    // Answer wrong on round 0 only.
    const log: DrillEvent[] = rounds.map((r, i) => ({
      answer: i === 0 ? !r.isSet : r.isSet,
      round: i,
      t: 700 * (i + 1),
    }));
    const out = replay("isset", s, log);
    expect(reason(out)).toBe("accepted");
    if (!out.ok) return;
    expect(out.result).toMatchObject({ durationMs: 14_000, meanMs: 700, misses: 1, score: 19 });
    const attempts = out.result.typeStats.reduce((a, x) => a + x.drillAttempts, 0);
    expect(attempts).toBe(rounds.filter((r) => r.isSet).length);
    expect(out.result.typeStats.reduce((a, x) => a + x.drillMs, 0)).toBe(700 * attempts);
  });

  test("accepts a genuine third-card log with per-type stats for the completed set", () => {
    const s = seed("third", 0, 6);
    const rounds = thirdCardRounds(s);
    const log: DrillEvent[] = rounds.map((r, i) => ({
      answer: i < 2 ? r.options.find((o) => o !== r.answer)! : r.answer,
      round: i,
      t: 1000 * (i + 1),
    }));
    const out = replay("third", s, log);
    expect(reason(out)).toBe("accepted");
    if (!out.ok) return;
    expect(out.result).toMatchObject({ durationMs: 20_000, meanMs: 1000, misses: 2, score: 18 });
    expect(out.result.typeStats[6]).toMatchObject({
      drillAttempts: 20,
      drillCorrect: 18,
      drillMs: 20_000,
    });
  });

  test("rejects rounds out of order, missing, or answered twice, and bad answers", () => {
    const s = seed("third");
    const rounds = thirdCardRounds(s);
    const log: DrillEvent[] = rounds.map((r, i) => ({
      answer: r.answer,
      round: i,
      t: 1000 * (i + 1),
    }));
    const swapped = log.map((e, i) =>
      i === 3 ? { ...e, round: 4 } : i === 4 ? { ...e, round: 3 } : e,
    );
    const twice = log.map((e, i) => (i === 5 ? { ...e, round: 4 } : e));
    const notOption = [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !rounds[0].options.includes(c))!;
    expect(reason(replay("third", s, swapped))).toContain("round out of order");
    expect(reason(replay("third", s, twice))).toContain("round out of order");
    expect(reason(replay("third", s, log.slice(0, -1)))).toContain("expected 20 answers");
    expect(
      reason(replay("third", s, [{ ...log[0], answer: notOption }, ...log.slice(1)])),
    ).toContain("not an option");
    expect(reason(replay("isset", seed("isset"), log))).toContain("must be a boolean");
  });
});

test("rejects a seed that is malformed or for another mode", () => {
  expect(reason(replay("full", "full:short", []))).toContain("seed");
  expect(reason(replay("full", seed("findall"), []))).toContain("seed");
  expect(reason(replay("bogus", seed("full"), []))).toContain("seed");
  expect(reason(replay("full", seed("full", 0, 3), []))).toContain("seed");
});

describe("ranked pace", () => {
  test.each(["full", "trial60", "trial180"])("%s counts fresh takes, not misses", (mode) => {
    const s = seed(mode);
    const trialMs = mode === "trial60" ? 60_000 : 180_000;
    const { events } = changingLog(s, mode !== "full", 1000, (t) => t > trialMs - 3000);
    const log = [
      { cards: wrongOn(startDeal(s).state.board), t: 0 },
      ...events.map((e) => ({ ...e, t: e.t + 3000 })),
    ];
    const out = replay(mode, s, log);
    expect(out).toMatchObject({ ok: true, result: { takes: events.length, misses: 1 } });
  });

  test.each(["findall", "daily"])("%s does not count a re-claim as another take", (mode) => {
    const s = mode === "daily" ? "daily:2026-11-23" : seed(mode);
    const log = findAllLog(s);
    const out = replay(mode, s, [log[0], { ...log[0], t: 1100 }, ...log.slice(1)]);
    expect(out).toMatchObject({ ok: true, result: { takes: log.length } });
  });

  test.each(["isset", "third"])("%s counts every answer, including wrong ones", (mode) => {
    const s = seed(mode);
    const log =
      mode === "isset"
        ? isSetRounds(s).map((r, round) => ({ answer: !r.isSet, round, t: (round + 1) * 300 }))
        : thirdCardRounds(s).map((r, round) => ({
            answer: r.options.find((card) => card !== r.answer)!,
            round,
            t: (round + 1) * 300,
          }));
    expect(replay(mode, s, log)).toMatchObject({
      ok: true,
      result: { takes: DRILL_ROUNDS, misses: DRILL_ROUNDS, score: 0 },
    });
  });

  test.each(MODES)(
    "%s applies its floor only to ranking, including the boundary and zero takes",
    (mode) => {
      expect(MIN_RANKED_MS_PER_SET).toBe(1000);
      expect(MIN_RANKED_MS_PER_ANSWER).toBe(300);
      const floor = mode === "isset" || mode === "third" ? 300 : 1000;
      const out = replay("trial60", seed("trial60"), []);
      if (!out.ok) throw new Error(out.reason);
      expect(out.result.takes).toBe(0);
      expect(humanPace(mode, { ...out.result, durationMs: 0 })).toBe(true);
      for (const delta of [-1, 0, 1]) {
        expect(humanPace(mode, { ...out.result, takes: 20, durationMs: 20 * floor + delta })).toBe(
          delta >= 0,
        );
      }
    },
  );
});
