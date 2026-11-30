import { replay, setsOn, thirdCard } from "@set/core";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { AccessibilityInfo } from "react-native";
import ResultsScreen from "../app/results/[id]";
import SoloScreen from "../app/solo/[mode]";
import { REPRESS_MS } from "../components/Card";
import { getResult, queuedResultIds, saveResult, type LocalResult } from "../db";
import { GATHER_MS } from "../gather";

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
  await advance(GATHER_MS);
  expect(screen.getByTestId(`card-${board[0]}`)).not.toBeSelected();

  await advance(1900);
  expect(screen.queryByTestId("lockout-overlay")).toBeNull();
  await fireEvent(screen.getByTestId(`card-${board[0]}`), "pressIn");
  await advance(GATHER_MS);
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

/**
 * Fingers that land in the same frame arrive as one native touch event: React Native dispatches it
 * to each touched card in turn, every dispatch carrying all of the frame's touches, with no render
 * between them (RCTSurfaceTouchHandler's _dispatchActiveTouches).
 */
let nextTouch = 0;
const touchTogether = (cards: number[], timestamp = performance.now()) => {
  const changedTouches = cards.map(() => ({ identifier: nextTouch++, timestamp }));
  const starts = cards.map((id) => screen.getByTestId(`card-${id}`).props.onTouchStart);
  const nativeEvent = { changedTouches, timestamp, touches: changedTouches };
  return act(() => starts.forEach((start) => start({ nativeEvent })));
};
const touchEvent = (timestamp: number) => ({ nativeEvent: { timestamp } });

test.each(["trial60", "findall"])(
  "%s: three cards touched at once all select and are checked as one claim",
  async (mode) => {
    mockParams = { mode };
    await render(<SoloScreen />);
    await advance(500);
    const set = setsOn(boardIds())[0];
    await touchTogether(set);
    expect(screen.getByTestId("game-status")).toHaveTextContent(
      mode === "trial60" ? "Sets 1" : /^Found 1 of/,
    );
    expect(screen.queryByTestId("lockout-overlay")).toBeNull();
    for (const id of boardIds()) expect(screen.getByTestId(`card-${id}`)).not.toBeSelected();

    await advance(500);
    await touchTogether(wrongTriple(boardIds()));
    expect(screen.getByTestId("lockout-overlay")).toBeTruthy();
  },
);

test("two fingers in one frame and the third a frame later take the set", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  await advance(500);
  const set = setsOn(boardIds())[0];
  await touchTogether(set.slice(0, 2));
  await advance(8);
  await touchTogether(set.slice(2));
  expect(screen.getByTestId("game-status")).toHaveTextContent("Sets 1");
});

test("a card touched alone shows its ring once the wait for other fingers is over", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  const [a] = boardIds();
  await touchTogether([a]);
  await advance(GATHER_MS - 1);
  expect(screen.getByTestId(`card-${a}`)).not.toBeSelected();
  await advance(1);
  expect(screen.getByTestId(`card-${a}`)).toBeSelected();
});

test("fingers that land a few frames apart never show one ring ahead of the others", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  await advance(500);
  const [a, b, c] = setsOn(boardIds())[0];
  await touchTogether([a]);
  await advance(GATHER_MS - 10);
  // The second finger restarts the first one's wait.
  await touchTogether([b]);
  await advance(GATHER_MS - 10);
  expect(screen.getByTestId(`card-${a}`)).not.toBeSelected();
  expect(screen.getByTestId(`card-${b}`)).not.toBeSelected();
  // The claim's last card draws at once.
  await touchTogether([c]);
  expect(screen.getByTestId("game-status")).toHaveTextContent("Sets 1");
});

test("a card deselected as another finger selects one keeps its ring until both draw", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  const [a, b] = boardIds();
  await touchTogether([a]);
  await advance(990);
  expect(screen.getByTestId(`card-${a}`)).toBeSelected();
  await touchTogether([a, b]);
  await advance(GATHER_MS - 10);
  // The clock has rendered meanwhile, and the board still shows the selection from before the tap.
  expect(screen.getByTestId("game-clock")).toHaveTextContent("0:59");
  expect(screen.getByTestId(`card-${a}`)).toBeSelected();
  expect(screen.getByTestId(`card-${b}`)).not.toBeSelected();
  await advance(10);
  expect(screen.getByTestId(`card-${a}`)).not.toBeSelected();
  expect(screen.getByTestId(`card-${b}`)).toBeSelected();
});

test("with a screen reader on, a card shows its ring as soon as it is activated", async () => {
  jest.mocked(AccessibilityInfo.isScreenReaderEnabled).mockResolvedValueOnce(true);
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  const [a] = boardIds();
  await fireEvent(screen.getByTestId(`card-${a}`), "accessibilityTap");
  expect(screen.getByTestId(`card-${a}`)).toBeSelected();
});

test("a finger whose contact drops and lands again at once stays one press", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  const [a] = boardIds();
  const card = () => screen.getByTestId(`card-${a}`);
  await fireEvent(card(), "touchStart", touchEvent(1000));
  await fireEvent(card(), "touchEnd", touchEvent(1020));
  await fireEvent(card(), "touchStart", touchEvent(1030));
  await advance(GATHER_MS);
  expect(card()).toBeSelected();
  // A contact that flickers again is still the same press.
  await fireEvent(card(), "touchStart", touchEvent(1030 + REPRESS_MS - 10));
  await advance(GATHER_MS);
  expect(card()).toBeSelected();
  // A deliberate second tap still deselects.
  await fireEvent(card(), "touchStart", touchEvent(1500));
  await advance(GATHER_MS);
  expect(card()).not.toBeSelected();
});

test("two fingers on one card in the same frame select it once", async () => {
  // Two fingers on two symbols of one card are two touched views: both dispatches bubble to it.
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  const [a] = boardIds();
  await touchTogether([a, a]);
  await advance(GATHER_MS);
  expect(screen.getByTestId(`card-${a}`)).toBeSelected();
});

test("a third card the 400 ms take gap held back counts when tapped again right after", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  await advance(500);
  await touchTogether(setsOn(boardIds())[0]);
  // The second set's third card lands 370 ms after the take, inside the gap, and the retry 40 ms
  // later, past the gap but inside the card's re-press window had the ignored touch opened it.
  await advance(370);
  const second = setsOn(boardIds())[0];
  await touchTogether(second);
  expect(screen.getByTestId("game-status")).toHaveTextContent("Sets 1");
  await advance(40);
  expect(40).toBeLessThan(REPRESS_MS);
  await touchTogether([second[2]]);
  expect(screen.getByTestId("game-status")).toHaveTextContent("Sets 2");
});

test("overlapping touches, each finger still down as the next lands, take the set", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  await advance(500);
  const set = setsOn(boardIds())[0];
  // No touchEnd between them: every finger is still down when the next starts.
  await fireEvent(screen.getByTestId(`card-${set[0]}`), "touchStart", touchEvent(0));
  await fireEvent(screen.getByTestId(`card-${set[1]}`), "touchStart", touchEvent(0));
  await advance(GATHER_MS);
  expect(screen.getByTestId(`card-${set[0]}`)).toBeSelected();
  expect(screen.getByTestId(`card-${set[1]}`)).toBeSelected();
  await fireEvent(screen.getByTestId(`card-${set[2]}`), "touchStart", touchEvent(0));
  expect(screen.getByTestId("game-status")).toHaveTextContent("Sets 1");
});

test("a finger that slides onto a card or is cancelled by iOS changes no selection", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  const [a, b] = boardIds();
  await fireEvent(screen.getByTestId(`card-${a}`), "touchStart", touchEvent(0));
  await fireEvent(screen.getByTestId(`card-${b}`), "touchMove");
  await advance(GATHER_MS);
  expect(screen.getByTestId(`card-${b}`)).not.toBeSelected();
  // A system gesture cancels touches after they began; the selection they made stands.
  await fireEvent(screen.getByTestId(`card-${a}`), "touchCancel");
  await advance(GATHER_MS);
  expect(screen.getByTestId(`card-${a}`)).toBeSelected();
});

test("four cards touched at once: the first three are checked and the fourth starts anew", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  await advance(500);
  const set = setsOn(boardIds())[0];
  const fourth = boardIds().find((c) => !set.includes(c))!;
  await touchTogether([...set, fourth]);
  expect(screen.getByTestId("game-status")).toHaveTextContent("Sets 1");
  await advance(GATHER_MS);
  expect(screen.getByTestId(`card-${fourth}`)).toBeSelected();
});
