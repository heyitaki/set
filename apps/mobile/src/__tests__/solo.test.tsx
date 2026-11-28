import { replay, setsOn, thirdCard } from "@set/core";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import ResultsScreen from "../app/results/[id]";
import SoloScreen from "../app/solo/[mode]";
import { getResult, queuedResultIds, saveResult, type LocalResult } from "../db";

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: () => null,
  Stack: { Screen: () => null },
  router: { replace: jest.fn() },
  useIsFocused: () => true,
  useLocalSearchParams: () => mockParams,
}));

const boardIds = () =>
  screen.getAllByTestId(/^card-\d+$/).map((el) => Number(el.props.testID.slice(5)));

/** Three board cards that are not a set. */
function wrongTriple(board: number[]): number[] {
  const [a, b] = board;
  return [a, b, board.find((c) => c !== a && c !== b && c !== thirdCard(a, b))!];
}

async function claim(cards: number[]) {
  for (const id of cards) await fireEvent(screen.getByTestId(`card-${id}`), "pressIn");
  // A finished game saves in the task after its last touch.
  await advance(0);
}

const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(router.replace).mockClear();
});
afterEach(() => jest.useRealTimers());

test("a wrong claim dims the board with a 3 s countdown and ignores taps until it ends", async () => {
  mockParams = { mode: "full" };
  await render(<SoloScreen />);
  const board = boardIds();
  await claim(wrongTriple(board));

  expect(screen.getByTestId("lockout-overlay")).toHaveTextContent("3");
  await advance(1100);
  expect(screen.getByTestId("lockout-overlay")).toHaveTextContent("2");
  await fireEvent(screen.getByTestId(`card-${board[0]}`), "pressIn");
  expect(screen.getByTestId(`card-${board[0]}`)).not.toBeSelected();

  await advance(1900);
  expect(screen.queryByTestId("lockout-overlay")).toBeNull();
  await fireEvent(screen.getByTestId(`card-${board[0]}`), "pressIn");
  expect(screen.getByTestId(`card-${board[0]}`)).toBeSelected();
});

test("a finished trial writes a local result with its event log and opens Results", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  await advance(500);
  const set = setsOn(boardIds())[0];
  await claim(set);
  expect(screen.getByTestId("game-status")).toHaveTextContent("Sets 1");
  await advance(1000);
  await claim(wrongTriple(boardIds()));
  await advance(60_000);

  expect(router.replace).toHaveBeenCalledTimes(1);
  const id = jest.mocked(router.replace).mock.calls[0][0].toString().replace("/results/", "");
  const r = getResult(id)!;
  expect(r).toMatchObject({ durationMs: 60_000, misses: 1, mode: "trial60", score: 1, uid: null });
  expect(r.seed).toMatch(/^trial60:/);
  expect(r.events).toEqual([
    { cards: set, t: 500 },
    { cards: expect.any(Array), t: 1500 },
  ]);
  // The server's replay derives the same result from the stored log.
  expect(replay(r.mode, r.seed, r.events)).toMatchObject({ ok: true, result: { score: 1 } });
  // A guest result stays out of the sync queue (req 27 imports it instead).
  expect(queuedResultIds()).toEqual([]);

  jest.useRealTimers();
  mockParams = { id };
  await render(<ResultsScreen />);
  expect(screen.getByTestId("result-score")).toHaveTextContent("1 set");
  expect(screen.getByTestId("result-delta")).toHaveTextContent("First game in this mode");
  await fireEvent.press(screen.getByTestId("play-again"));
  expect(router.replace).toHaveBeenLastCalledWith("/solo/trial60");
});

test("a full deck played to the end stores a result the server replay accepts", async () => {
  mockParams = { mode: "full" };
  await render(<SoloScreen />);
  let takes = 0;
  while (!jest.mocked(router.replace).mock.calls.length) {
    await advance(500);
    await claim(setsOn(boardIds())[0]);
    takes++;
  }
  const id = jest.mocked(router.replace).mock.calls[0][0].toString().replace("/results/", "");
  const r = getResult(id)!;
  expect(r.events).toHaveLength(takes);
  expect(r).toMatchObject({ durationMs: takes * 500, misses: 0, score: takes * 500 });
  expect(replay(r.mode, r.seed, r.events)).toMatchObject({
    ok: true,
    result: { durationMs: takes * 500 },
  });
});

test("results show the delta against the personal best, and signed-in results queue for sync", async () => {
  const base: LocalResult = {
    challengeId: null,
    durationMs: 9_000,
    events: [],
    id: "a",
    localDate: "2026-11-20",
    meanMs: null,
    misses: 0,
    mode: "full",
    score: 9_000,
    seed: "full:ABCDEFGHJKMN",
    startedAt: 1,
    uid: "u1",
  };
  saveResult(base);
  saveResult({ ...base, durationMs: 6_500, id: "b", score: 6_500 });
  expect(queuedResultIds()).toEqual(["a", "b"]);

  mockParams = { id: "b" };
  await render(<ResultsScreen />);
  expect(screen.getByTestId("result-score")).toHaveTextContent("0:06.5");
  expect(screen.getByTestId("result-delta")).toHaveTextContent("New personal best, 2.5 s better");
});

test("a take under 400 ms after the last one is held back, so the log still replays", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  await advance(500);
  const first = setsOn(boardIds())[0];
  await claim(first);
  await advance(300);
  const second = setsOn(boardIds())[0];
  await claim(second);
  expect(screen.getByTestId("game-status")).toHaveTextContent("Sets 1");
  // Past the gap, the same third card completes the take.
  await advance(100);
  await fireEvent(screen.getByTestId(`card-${second[2]}`), "pressIn");
  expect(screen.getByTestId("game-status")).toHaveTextContent("Sets 2");
  await advance(60_000);
  const id = jest.mocked(router.replace).mock.calls[0][0].toString().replace("/results/", "");
  const r = getResult(id)!;
  expect(r.events).toMatchObject([{ t: 500 }, { t: 900 }]);
  expect(replay(r.mode, r.seed, r.events)).toMatchObject({ ok: true, result: { score: 2 } });
});

test("a trial counts down whole seconds from its full length and shows no deck count", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  const clock = () => screen.getByTestId("game-clock");
  expect(clock()).toHaveTextContent("1:00");
  await advance(900);
  expect(clock()).toHaveTextContent("1:00");
  await advance(200);
  expect(clock()).toHaveTextContent("0:59");
  expect(screen.queryByTestId("deck-left")).toBeNull();
  await advance(58_800);
  expect(clock()).toHaveTextContent("0:01");
});

test("full deck counts up whole seconds over the cards left in the deck", async () => {
  mockParams = { mode: "full", seed: "full:ABCDEFGHJKMN" };
  await render(<SoloScreen />);
  const dealt = boardIds().length;
  expect(screen.getByTestId("game-clock")).toHaveTextContent("0:00");
  expect(screen.getByTestId("deck-left")).toHaveTextContent(String(81 - dealt));
  await advance(1500);
  expect(screen.getByTestId("game-clock")).toHaveTextContent("0:01");
  await claim(setsOn(boardIds())[0]);
  expect(screen.getByTestId("deck-left")).toHaveTextContent(String(81 - 3 - boardIds().length));
});

test.each(["findall", "daily"])("%s shows the sets found and no deck count", async (mode) => {
  mockParams = { mode };
  await render(<SoloScreen />);
  expect(screen.getByTestId("game-status")).toHaveTextContent(/^Found 0 of \d$/);
  expect(screen.queryByTestId("deck-left")).toBeNull();
});
