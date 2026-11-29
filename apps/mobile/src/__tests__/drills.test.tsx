import {
  findAllBoard,
  isSetRounds,
  replay,
  setMask,
  setsOn,
  thirdCard,
  thirdCardRounds,
} from "@set/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { router } from "expo-router";
import React from "react";
import { StyleSheet } from "react-native";
import DevGolden from "../app/dev/golden";
import DevSeed from "../app/dev/seed/[seed]";
import ResultsScreen from "../app/results/[id]";
import SoloScreen from "../app/solo/[mode]";
import { getResult, hasPlayed } from "../db";
import { feedback } from "../feedback";

let mockFocused = true;
let mockParams: Record<string, string> = {};
const mockRedirect = jest.fn<null, [{ href: string }]>(() => null);
jest.mock("expo-router", () => ({
  Redirect: (p: { href: string }) => mockRedirect(p),
  Stack: { Screen: () => null },
  router: { replace: jest.fn() },
  useIsFocused: () => mockFocused,
  useLocalSearchParams: () => mockParams,
}));

let mockReduce = false;
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("react-native-reanimated"),
  __esModule: true,
  useReducedMotion: () => mockReduce,
}));

const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));

async function claim(cards: number[]) {
  for (const id of cards) await fireEvent(screen.getByTestId(`card-${id}`), "pressIn");
  // A finished game saves in the task after its last touch.
  await advance(0);
}

/** The result the screen stored and opened Results for. */
function finished() {
  expect(router.replace).toHaveBeenCalledTimes(1);
  const id = jest.mocked(router.replace).mock.calls[0][0].toString().replace("/results/", "");
  return getResult(id)!;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(router.replace).mockClear();
  mockRedirect.mockClear();
  mockFocused = true;
  mockReduce = false;
});
afterEach(() => jest.useRealTimers());

test("the drill clock counts whole seconds from mount", async () => {
  mockParams = { mode: "isset" };
  await render(<SoloScreen />);
  expect(screen.getByTestId("game-clock")).toHaveTextContent(/^0:00$/);
  await advance(900);
  expect(screen.getByTestId("game-clock")).toHaveTextContent(/^0:00$/);
  await advance(200);
  expect(screen.getByTestId("game-clock")).toHaveTextContent(/^0:01$/);
  await advance(60_000);
  expect(screen.getByTestId("game-clock")).toHaveTextContent(/^1:01$/);
});

test("find-all records the time to find every set; a re-claim is free and shows already found", async () => {
  const seed = "findall:ABCDEFGHJKMN";
  mockParams = { mode: "findall", seed };
  await render(<SoloScreen />);
  const { k } = findAllBoard(seed);
  const sets = setsOn(findAllBoard(seed).board);
  expect(screen.getByTestId("game-status")).toHaveTextContent(`Found 0 of ${k}`);

  await advance(500);
  await claim(sets[0]);
  await claim(sets[0]);
  expect(screen.getByTestId("game-notice")).toHaveTextContent("Already found");
  expect(screen.queryByTestId("lockout-overlay")).toBeNull();
  expect(screen.getByTestId("game-status")).toHaveTextContent(`Found 1 of ${k}`);
  // Found sets stay on the board and are listed under it.
  expect(screen.getByTestId(`card-${sets[0][0]}`)).toBeTruthy();
  expect(within(screen.getByTestId("found-sets")).getAllByTestId(/^found-card-/)).toHaveLength(3);

  for (const set of sets.slice(1)) {
    await advance(500);
    await claim(set);
  }
  const r = finished();
  const t = 500 * k;
  expect(r).toMatchObject({ durationMs: t, misses: 0, mode: "findall", score: t, seed });
  expect(r.events).toHaveLength(k + 1);
  expect(replay(r.mode, r.seed, r.events)).toMatchObject({ ok: true, result: { durationMs: t } });
});

test("leaving between the last touch and the save keeps the game and opens no Results", async () => {
  const seed = "findall:NMKJHGFEDCBA";
  mockParams = { mode: "findall", seed };
  const { unmount } = await render(<SoloScreen />);
  for (const set of setsOn(findAllBoard(seed).board)) {
    await advance(500);
    for (const id of set) await fireEvent(screen.getByTestId(`card-${id}`), "pressIn");
  }
  expect(hasPlayed(seed, null)).toBe(false);
  await unmount();
  await advance(0);
  expect(hasPlayed(seed, null)).toBe(true);
  expect(router.replace).not.toHaveBeenCalled();
});

test("the daily plays today's UTC board and records it under that seed", async () => {
  jest.setSystemTime(new Date("2026-11-23T23:59:59Z"));
  mockParams = { mode: "daily" };
  await render(<SoloScreen />);
  const sets = setsOn(findAllBoard("daily:2026-11-23").board);
  for (const set of sets) {
    await advance(500);
    await claim(set);
  }
  // Finishing past UTC midnight still counts for the date it started on (req 14).
  const r = finished();
  expect(r.seed).toBe("daily:2026-11-23");
  expect(replay(r.mode, r.seed, r.events)).toMatchObject({ ok: true });
  expect(hasPlayed("daily:2026-11-23", null)).toBe(true);
  expect(hasPlayed("daily:2026-11-24", null)).toBe(false);
});

test("is-it-a-set records 20 answers with accuracy and mean ms the replay agrees with", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  mockParams = { mode: "isset", seed };
  await render(<SoloScreen />);
  const rounds = isSetRounds(seed);
  for (const [i, round] of rounds.entries()) {
    expect(screen.getByTestId("drill-round")).toHaveTextContent(`Round ${i + 1} of 20`);
    await advance(700);
    // Round 0 answered wrong; drills have no lockout, so the next round follows at once.
    const yes = i === 0 ? !round.isSet : round.isSet;
    await fireEvent(screen.getByTestId(yes ? "answer-yes" : "answer-no"), "touchStart");
  }
  await advance(0);
  const r = finished();
  expect(r).toMatchObject({ durationMs: 14_000, meanMs: 700, misses: 1, mode: "isset", score: 19 });
  expect(r.events[0]).toEqual({ answer: !rounds[0].isSet, round: 0, t: 700 });
  expect(replay(r.mode, r.seed, r.events)).toMatchObject({ ok: true, result: { score: 19 } });
});

test("the options row leaves a pixel against wrapping but centers on its cards", async () => {
  mockParams = { mode: "third" };
  await render(<SoloScreen />);
  const row = StyleSheet.flatten(screen.getByTestId("drill-options").props.style);
  const [card] = within(screen.getByTestId("drill-options")).getAllByTestId(/^card-\d+$/);
  const cardW = StyleSheet.flatten(card.props.style).width;
  const cols = Math.round((row.width + row.marginRight + 10) / (cardW + 10));
  expect(row.width).toBeGreaterThan(cols * cardW + (cols - 1) * 10);
  expect(row.width + row.marginRight).toBeCloseTo(cols * cardW + (cols - 1) * 10);
});

test("a second touch before the next round renders answers nothing", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  mockParams = { mode: "isset", seed };
  await render(<SoloScreen />);
  await advance(700);
  const yes = screen.getByTestId("answer-yes");
  const { onTouchStart } = yes.props as { onTouchStart(): void };
  await act(() => {
    onTouchStart();
    onTouchStart();
  });
  expect(screen.getByTestId("drill-round")).toHaveTextContent("Round 2 of 20");
});

test("a contact that lands again just after the next round renders answers nothing", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  mockParams = { mode: "isset", seed };
  await render(<SoloScreen />);
  await advance(700);
  await fireEvent(screen.getByTestId("answer-yes"), "touchStart");
  expect(screen.getByTestId("drill-round")).toHaveTextContent("Round 2 of 20");
  await advance(30);
  await fireEvent(screen.getByTestId("answer-yes"), "touchStart");
  expect(screen.getByTestId("drill-round")).toHaveTextContent("Round 2 of 20");
  await advance(150);
  await fireEvent(screen.getByTestId("answer-yes"), "touchStart");
  expect(screen.getByTestId("drill-round")).toHaveTextContent("Round 3 of 20");
});

test("an answer while a miss is still showing leaves one board", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  mockParams = { mode: "isset", seed };
  await render(<SoloScreen />);
  const rounds = isSetRounds(seed);
  await fireEvent(screen.getByTestId(rounds[0].isSet ? "answer-no" : "answer-yes"), "touchStart");
  await advance(100);
  expect(screen.getAllByTestId(/^miss-card-/, { includeHiddenElements: true })).toHaveLength(3);
  await fireEvent(screen.getByTestId(rounds[1].isSet ? "answer-yes" : "answer-no"), "touchStart");
  expect(screen.getByTestId("drill-round")).toHaveTextContent("Round 3 of 20");
  await advance(0);
  expect(screen.getAllByTestId(/^card-\d+$/)).toHaveLength(3);
});

/** The delay before a current-round card starts to flip (or fade) in. */
function dealDelay(id: number) {
  let node = screen.getByTestId(`card-${id}`).parent;
  while (node && !("entering" in node.props)) node = node.parent;
  return (node!.props.entering as { getDelay(): number }).getDelay();
}
const missCards = () =>
  screen
    .queryAllByTestId(/^miss-card-/, { includeHiddenElements: true })
    .map((n) => Number(n.props.testID.replace("miss-card-", "")));
const wrong = (isSet: boolean) => (isSet ? "answer-no" : "answer-yes");
const right = (isSet: boolean) => (isSet ? "answer-yes" : "answer-no");

test("the round after a miss flips in once the miss has left, so their cards never overlap", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  mockParams = { mode: "isset", seed };
  await render(<SoloScreen />);
  const rounds = isSetRounds(seed);
  await fireEvent(screen.getByTestId(wrong(rounds[0].isSet)), "touchStart");
  expect(missCards().sort()).toEqual([...rounds[0].cards].sort());
  for (const id of rounds[1].cards) expect(dealDelay(id)).toBe(150);

  // A correct answer while the miss still shows drops it and deals the next round at once.
  await advance(100);
  await fireEvent(screen.getByTestId(right(rounds[1].isSet)), "touchStart");
  await advance(0);
  expect(missCards()).toEqual([]);
  for (const id of rounds[2].cards) expect(dealDelay(id)).toBe(0);
});

test("the missed round is gone when the next round's delayed deal starts", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  mockParams = { mode: "isset", seed };
  await render(<SoloScreen />);
  const rounds = isSetRounds(seed);
  await fireEvent(screen.getByTestId(wrong(rounds[0].isSet)), "touchStart");
  await advance(140);
  expect(missCards()).toHaveLength(3);
  await advance(10);
  expect(missCards()).toEqual([]);
});

test("a miss during a miss shows only the latest one", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  mockParams = { mode: "isset", seed };
  await render(<SoloScreen />);
  const rounds = isSetRounds(seed);
  await fireEvent(screen.getByTestId(wrong(rounds[0].isSet)), "touchStart");
  await advance(100);
  await fireEvent(screen.getByTestId(wrong(rounds[1].isSet)), "touchStart");
  await advance(0);
  expect(missCards().sort()).toEqual([...rounds[1].cards].sort());
  for (const id of rounds[2].cards) expect(dealDelay(id)).toBe(150);
});

test("under Reduce Motion the round after a miss fades in after the miss fades out", async () => {
  mockReduce = true;
  const seed = "isset:ABCDEFGHJKMN";
  mockParams = { mode: "isset", seed };
  await render(<SoloScreen />);
  const rounds = isSetRounds(seed);
  await fireEvent(screen.getByTestId(wrong(rounds[0].isSet)), "touchStart");
  for (const id of rounds[1].cards) expect(dealDelay(id)).toBe(120);
  await advance(110);
  expect(missCards()).toHaveLength(3);
  await advance(10);
  expect(missCards()).toEqual([]);
});

test("missing the last round draws no ghost over its own cards", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  mockParams = { mode: "isset", seed };
  await render(<SoloScreen />);
  const rounds = isSetRounds(seed);
  for (const [i, round] of rounds.entries()) {
    await advance(700);
    const last = i === rounds.length - 1;
    await fireEvent(
      screen.getByTestId(last ? wrong(round.isSet) : right(round.isSet)),
      "touchStart",
    );
  }
  expect(missCards()).toEqual([]);
});

test("turning Reduce Motion on after a miss does not show the miss again", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  mockParams = { mode: "isset", seed };
  await render(<SoloScreen />);
  const rounds = isSetRounds(seed);
  await fireEvent(screen.getByTestId(rounds[0].isSet ? "answer-no" : "answer-yes"), "touchStart");
  const ghost = () => screen.queryAllByTestId(/^miss-card-/, { includeHiddenElements: true });
  expect(ghost()).toHaveLength(3);
  await advance(300);
  expect(ghost()).toHaveLength(0);
  mockReduce = true;
  await screen.rerender(<SoloScreen />);
  expect(ghost()).toHaveLength(0);
});

test("a third-card practice run keeps its mask in the seed and in Play again", async () => {
  mockParams = { mode: "third", mask: "8" };
  await render(<SoloScreen />);
  for (let i = 0; i < 20; i++) {
    await advance(1000);
    const [a, b] = within(screen.getByTestId("drill-shown"))
      .getAllByTestId(/^card-\d+$/)
      .map((el) => Number(el.props.testID.slice(5)));
    await fireEvent(screen.getByTestId(`card-${thirdCard(a, b)}`), "pressIn");
  }
  await advance(0);
  const r = finished();
  expect(r.seed).toMatch(/^third:[A-Z2-9]{12}:m8$/);
  expect(r).toMatchObject({ meanMs: 1000, misses: 0, score: 20 });
  // Every round's completed set has the practiced type (req 13).
  expect(thirdCardRounds(r.seed).every((x) => setMask(x.shown[0], x.shown[1]) === 8)).toBe(true);
  expect(replay(r.mode, r.seed, r.events)).toMatchObject({ ok: true, result: { score: 20 } });

  jest.useRealTimers();
  mockParams = { id: r.id };
  await render(<ResultsScreen />);
  expect(screen.getByTestId("result-score")).toHaveTextContent("20 correct");
  await fireEvent.press(screen.getByTestId("play-again"));
  expect(router.replace).toHaveBeenLastCalledWith("/solo/third?mask=8");
});

test("a seed that does not fit the mode goes home", async () => {
  mockParams = { mode: "isset", seed: "third:ABCDEFGHJKMN" };
  await render(<SoloScreen />);
  expect(mockRedirect).toHaveBeenCalledWith({ href: "/" });
});

test("dev links play a fixed seed and show the golden vector", async () => {
  mockParams = { seed: "findall:ABCDEFGHJKMN:m3" };
  await render(<DevSeed />);
  expect(mockRedirect).toHaveBeenCalledWith({
    href: "/solo/findall?seed=findall%3AABCDEFGHJKMN%3Am3",
  });

  await render(<DevGolden />);
  expect(screen.getByTestId("golden-vector")).toHaveTextContent(
    "50,69,11,74,7,33,35,23,80,18,26,41",
  );
});

test("a covered trial saves at its deadline and opens Results once when focused again", async () => {
  const seed = "trial60:NMKJHGFEDCBA";
  mockParams = { mode: "trial60", seed };
  const view = await render(<SoloScreen />);
  await advance(1000);
  mockFocused = false;
  await view.rerender(<SoloScreen />);
  await advance(59_000);
  await advance(1);
  expect(hasPlayed(seed, null)).toBe(true);
  expect(router.replace).not.toHaveBeenCalled();
  mockFocused = true;
  await view.rerender(<SoloScreen />);
  expect(finished()).toMatchObject({ seed, mode: "trial60", durationMs: 60_000 });
  mockFocused = false;
  await view.rerender(<SoloScreen />);
  mockFocused = true;
  await view.rerender(<SoloScreen />);
  expect(router.replace).toHaveBeenCalledTimes(1);
});

test.each([true, false])(
  "a drill answer queues its render after feedback (correct: %s)",
  async (correct) => {
    const seed = "isset:ABCDEFGHJKMN";
    mockParams = { mode: "isset", seed };
    const transition = jest.spyOn(React, "startTransition");
    const chime = jest.spyOn(feedback, correct ? "set" : "miss");
    try {
      await render(<SoloScreen />);
      transition.mockClear();
      const yes = correct === isSetRounds(seed)[0].isSet;
      await fireEvent(screen.getByTestId(yes ? "answer-yes" : "answer-no"), "touchStart");
      expect(chime).toHaveBeenCalledTimes(1);
      expect(transition).toHaveBeenCalledTimes(1);
      expect(chime.mock.invocationCallOrder[0]).toBeLessThan(
        transition.mock.invocationCallOrder[0],
      );
      expect(screen.getByTestId("drill-round")).toHaveTextContent("Round 2 of 20");
    } finally {
      transition.mockRestore();
      chime.mockRestore();
    }
  },
);
