import { findAllBoard, isSet, isSetRounds } from "@set/core";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { AppState, type AppStateStatus, type NativeEventSubscription } from "react-native";
import type * as Clock from "../clock";
import type * as Drill from "../components/Drill";
import type * as Game from "../game/useBoardGame";

// The clock subscribes when it loads, so the spy goes in before the first require. Feedback
// subscribes too, once a HUD mounts.
const listeners: ((s: AppStateStatus) => void)[] = [];
const setAppState = (s: AppStateStatus) => listeners.forEach((fn) => fn(s));
jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
  listeners.push(fn);
  return { remove: () => {} } as NativeEventSubscription;
});
const { activeNow } = jest.requireActual<typeof Clock>("../clock");
const { useBoardGame } = jest.requireActual<typeof Game>("../game/useBoardGame");
const { IsSetDrill } = jest.requireActual<typeof Drill>("../components/Drill");

jest.mock("expo-router", () => ({ router: { back: jest.fn() } }));

const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** 2s in play, 1s inactive (the app switcher), 20s backgrounded, then 1s more in play. */
async function leaveAndReturn() {
  await advance(2000);
  await act(() => setAppState("inactive"));
  await advance(1000);
  await act(() => setAppState("background"));
  await advance(20_000);
  await act(() => setAppState("active"));
  await advance(1000);
}

test("the drill clock stops while the app is not active and resumes from the same value", async () => {
  const start = activeNow();
  await advance(2000);
  await act(() => setAppState("inactive"));
  const paused = activeNow();
  expect(paused - start).toBe(2000);
  await advance(5000);
  // A second non-active state keeps the first pause's start.
  await act(() => setAppState("background"));
  await advance(15_000);
  expect(activeNow()).toBe(paused);
  await act(() => setAppState("active"));
  expect(activeNow()).toBe(paused);
  await advance(1000);
  expect(activeNow() - start).toBe(3000);
});

test("find-all's clock excludes time away; full deck still counts it", async () => {
  const findAll = await renderHook(() =>
    useBoardGame("findall", "findall:ABCDEFGHJKMN", jest.fn()),
  );
  const full = await renderHook(() => useBoardGame("full", "full:ABCDEFGHJKMN", jest.fn()));
  await leaveAndReturn();
  expect(findAll.result.current.elapsed).toBe(3);
  expect(full.result.current.elapsed).toBe(24);
});

test("a find-all lockout left for the background has the same time left on return", async () => {
  const seed = "findall:ABCDEFGHJKMN";
  const { result } = await renderHook(() => useBoardGame("findall", seed, jest.fn()));
  const [a, b, ...rest] = findAllBoard(seed).board;
  const c = rest.find((x) => !isSet(a, b, x))!;
  // A miss before the first tick: the deadline already carries the pauses of earlier tests.
  await advance(50);
  for (const id of [a, b, c]) await act(() => result.current.tap(id));
  expect(result.current.lockoutUntil! - performance.now()).toBe(3000);
  // 1.2s of the lockout passes in play around 20s in the background.
  await advance(1000);
  await act(() => setAppState("background"));
  await advance(20_000);
  await act(() => setAppState("active"));
  await advance(200);
  expect(result.current.lockoutUntil! - performance.now()).toBe(1800);
});

test("an is-it-a-set drill's clock and stored time exclude time away", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  const onFinish = jest.fn();
  await render(<IsSetDrill seed={seed} onFinish={onFinish} />);
  await advance(1000);
  await act(() => setAppState("background"));
  await advance(20_000);
  await act(() => setAppState("active"));
  await advance(200);
  expect(screen.getByTestId("game-clock")).toHaveTextContent(/^0:01$/);
  for (const round of isSetRounds(seed)) {
    await advance(500);
    await fireEvent(screen.getByTestId(round.isSet ? "answer-yes" : "answer-no"), "touchStart");
  }
  // The first answer came 1.7s into play, then one every 0.5s.
  expect(onFinish).toHaveBeenCalledWith(expect.objectContaining({ durationMs: 11_200, score: 20 }));
});
