import { findAllBoard, isSet, isSetRounds, replay, setsOn } from "@set/core";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react-native";
import { router } from "expo-router";
import {
  AppState,
  type AppStateStatus,
  type NativeEventSubscription,
  useColorScheme,
} from "react-native";
import type * as SoloRoute from "../app/solo/[mode]";
import type * as Clock from "../clock";
import type * as Drill from "../components/Drill";
import { getResult } from "../db";
import type * as Game from "../game/useBoardGame";
import { GATHER_MS } from "../gather";
import { updateSettings } from "../settings";

// The clock subscribes when it loads, so the spy goes in before the first require. Feedback
// subscribes too, once a HUD mounts.
const listeners: ((s: AppStateStatus) => void)[] = [];
const setAppState = (s: AppStateStatus) => listeners.forEach((fn) => fn(s));
jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
  listeners.push(fn);
  return { remove: () => {} } as NativeEventSubscription;
});
const { activeNow, useAppActive, usePausedMs } = jest.requireActual<typeof Clock>("../clock");
const { useBoardGame } = jest.requireActual<typeof Game>("../game/useBoardGame");
const { IsSetDrill } = jest.requireActual<typeof Drill>("../components/Drill");
const { default: SoloScreen } = jest.requireActual<typeof SoloRoute>("../app/solo/[mode]");

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: () => null,
  Stack: { Screen: () => null },
  router: { back: jest.fn(), replace: jest.fn() },
  useIsFocused: () => true,
  useLocalSearchParams: () => mockParams,
}));

const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const state = (s: AppStateStatus) => act(() => setAppState(s));

beforeEach(async () => {
  jest.useFakeTimers();
  await state("active");
  jest.mocked(router.replace).mockClear();
  await act(() => updateSettings({ theme: "classic" }));
});
afterEach(async () => {
  await cleanup();
  await state("active");
  jest.useRealTimers();
});

/** 2s in play, 1s inactive (the app switcher), 20s backgrounded, then 1s more in play. */
async function leaveAndReturn() {
  await advance(2000);
  await state("inactive");
  await advance(1000);
  await state("background");
  await advance(20_000);
  await state("active");
  await advance(1000);
}

/** Three cards on `board` that are not a set. */
function miss(board: number[]) {
  const [a, b, ...rest] = board;
  return [a, b, rest.find((x) => !isSet(a, b, x))!];
}

const boardIds = () =>
  screen.getAllByTestId(/^card-\d+$/).map((el) => Number(String(el.props.testID).slice(5)));

test("the solo clock stops while the app is not active and resumes from the same value", async () => {
  const start = activeNow();
  await advance(2000);
  await state("inactive");
  const paused = activeNow();
  expect(paused - start).toBe(2000);
  await advance(5000);
  // A second non-active state keeps the first pause's start.
  await state("background");
  await advance(15_000);
  expect(activeNow()).toBe(paused);
  await state("active");
  expect(activeNow()).toBe(paused);
  await advance(1000);
  expect(activeNow() - start).toBe(3000);
});

test("the pause signal re-renders only on a real pause or resume", async () => {
  const actives: boolean[] = [];
  const totals: number[] = [];
  await renderHook(() => actives.push(useAppActive()));
  await renderHook(() => totals.push(usePausedMs()));
  const before = totals[0];
  await state("inactive");
  await state("background");
  expect(actives).toEqual([true, false]);
  expect(totals).toEqual([before]);
  await advance(20_000);
  await state("active");
  await state("active");
  expect(actives).toEqual([true, false, true]);
  expect(totals).toEqual([before, before + 20_000]);
});

test("every board mode's clock excludes time away", async () => {
  const findAll = await renderHook(() =>
    useBoardGame("findall", "findall:ABCDEFGHJKMN", jest.fn()),
  );
  const full = await renderHook(() => useBoardGame("full", "full:ABCDEFGHJKMN", jest.fn()));
  await leaveAndReturn();
  expect(findAll.result.current.elapsed).toBe(3);
  expect(full.result.current.elapsed).toBe(3);
});

test("a trial's countdown reads the same before and after a background", async () => {
  mockParams = { mode: "trial60" };
  await render(<SoloScreen />);
  await advance(2000);
  const before = screen.getByTestId("game-clock").props.children as string;
  await state("background");
  await advance(20_000);
  await state("active");
  expect(screen.getByTestId("game-clock")).toHaveTextContent(before);
});

test("a trial paused with 50 ms left ends only after the resume, at its exact length", async () => {
  const onFinish = jest.fn();
  await renderHook(() => useBoardGame("trial60", "trial60:ABCDEFGHJKMN", onFinish));
  await advance(59_950);
  await state("inactive");
  await state("background");
  await advance(20_000);
  expect(onFinish).not.toHaveBeenCalled();
  await state("active");
  await advance(49);
  expect(onFinish).not.toHaveBeenCalled();
  await advance(1);
  expect(onFinish).toHaveBeenCalledTimes(1);
  expect(onFinish).toHaveBeenCalledWith(expect.objectContaining({ durationMs: 60_000 }));
});

test("full deck's event times and minimum take gap count active time", async () => {
  const onFinish = jest.fn();
  const { result } = await renderHook(() => useBoardGame("full", "full:ABCDEFGHJKMN", onFinish));
  const take = async (cards: number[]) => {
    for (const id of cards) await act(() => result.current.tap(id));
  };
  await advance(1000);
  await take(setsOn(result.current.board)[0]);
  await state("background");
  await advance(20_000);
  await state("active");
  // 300 ms of play since the last take is under the 400 ms gap, so the set is refused.
  await advance(300);
  const next = setsOn(result.current.board)[0];
  await take(next);
  expect(result.current.takes).toBe(1);
  await advance(100);
  await act(() => result.current.tap(next[2]));
  expect(result.current.takes).toBe(2);
  for (let n = 0; !onFinish.mock.calls.length && n < 30; n++) {
    await advance(400);
    await take(setsOn(result.current.board)[0]);
  }
  const saved = onFinish.mock.calls[0][0];
  expect(saved.events.slice(0, 2)).toMatchObject([{ t: 1000 }, { t: 1400 }]);
  expect(replay(saved.mode, saved.seed, saved.events)).toMatchObject({ ok: true });
});

test("a lockout across a pause keeps its time left, and returns with the cover's lift", async () => {
  mockParams = { mode: "findall", seed: "findall:ABCDEFGHJKMN" };
  await render(<SoloScreen />);
  for (const id of miss(boardIds())) await fireEvent(screen.getByTestId(`card-${id}`), "pressIn");
  await advance(1000);
  await state("inactive");
  expect(screen.getByTestId("pause-cover")).toBeTruthy();
  await state("background");
  await advance(20_000);
  // No timers run between the resume and these checks: one commit lifts the cover and restores the ring.
  await state("active");
  expect(screen.queryByTestId("pause-cover")).toBeNull();
  expect(screen.getByTestId("lockout-overlay")).toHaveTextContent("2");
});

test("a tap in the same task as the resume is still locked out", async () => {
  const { result } = await renderHook(() => useBoardGame("full", "full:ABCDEFGHJKMN", jest.fn()));
  await advance(50);
  for (const id of miss(result.current.board)) await act(() => result.current.tap(id));
  await advance(1000);
  await state("background");
  await advance(20_000);
  await act(() => {
    setAppState("active");
    result.current.tap(result.current.board[0]);
  });
  expect(result.current.lockoutUntil! - performance.now()).toBe(2000);
  // An accepted tap would have drawn its ring by now.
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([]);
});

test("a miss before the first tick has its whole lockout, after earlier pauses", async () => {
  const seed = "findall:ABCDEFGHJKMN";
  const { result } = await renderHook(() => useBoardGame("findall", seed, jest.fn()));
  // Earlier tests left a paused total, which `t0` and the deadline must both cancel.
  await advance(50);
  for (const id of miss(findAllBoard(seed).board)) await act(() => result.current.tap(id));
  expect(result.current.lockoutUntil! - performance.now()).toBe(3000);
  await advance(1000);
  await state("background");
  await advance(20_000);
  await state("active");
  await advance(200);
  expect(result.current.lockoutUntil! - performance.now()).toBe(1800);
});

test("the Daily stores time away, and still opens Results when a pause beats the save", async () => {
  mockParams = { mode: "daily" };
  await render(<SoloScreen />);
  const sets = setsOn(boardIds());
  for (const [i, set] of sets.entries()) {
    await advance(500);
    for (const id of set) await fireEvent(screen.getByTestId(`card-${id}`), "pressIn");
    if (i === 0) {
      await state("background");
      await advance(20_000);
      await state("active");
    }
  }
  // The last set saves in the next task; the app leaves first.
  await state("inactive");
  expect(router.replace).not.toHaveBeenCalled();
  await advance(0);
  const id = jest.mocked(router.replace).mock.calls[0][0].toString().replace("/results/", "");
  expect(getResult(id)!.durationMs).toBe(sets.length * 500 + 20_000);
});

test("an is-it-a-set drill's clock and stored time exclude time away", async () => {
  const seed = "isset:ABCDEFGHJKMN";
  const onFinish = jest.fn();
  await render(<IsSetDrill seed={seed} onFinish={onFinish} />);
  await advance(1000);
  await state("background");
  await advance(20_000);
  await state("active");
  await advance(200);
  expect(screen.getByTestId("game-clock")).toHaveTextContent(/^0:01$/);
  for (const round of isSetRounds(seed)) {
    await advance(500);
    await fireEvent(screen.getByTestId(round.isSet ? "answer-yes" : "answer-no"), "touchStart");
  }
  // The first answer came 1.7s into play, then one every 0.5s.
  expect(onFinish).toHaveBeenCalledWith(expect.objectContaining({ durationMs: 11_200, score: 20 }));
});

test.each(["full", "isset"])("the %s cover hides the game while not active", async (mode) => {
  mockParams = { mode };
  await render(<SoloScreen />);
  expect(screen.queryByTestId("pause-cover")).toBeNull();
  await state("inactive");
  const cover = screen.getByTestId("pause-cover");
  // The last child of the screen's root draws over the whole game.
  const root = screen.toJSON() as { children: unknown[] };
  expect(root.children.at(-1)).toMatchObject({ props: { testID: "pause-cover" } });
  expect(cover).toHaveProp("accessible", true);
  expect(cover).toHaveProp("accessibilityViewIsModal", true);
  expect(cover).toHaveProp("accessibilityLabel", "Paused");
  await state("active");
  expect(screen.queryByTestId("pause-cover")).toBeNull();
});

test("a game mounted mid-pause is covered from its first frame, in the card theme's field", async () => {
  mockParams = { mode: "full" };
  await state("inactive");
  // The store answers on the first render, not after an effect.
  const firstRender: boolean[] = [];
  await renderHook(() => firstRender.push(useAppActive()));
  expect(firstRender[0]).toBe(false);
  await render(<SoloScreen />);
  expect(screen.getByTestId("pause-cover")).toHaveStyle({ backgroundColor: "#dcefe4" });
  await act(() => updateSettings({ theme: "bold" }));
  expect(screen.getByTestId("pause-cover")).toHaveStyle({ backgroundColor: "#d9f2e9" });
});

test("the cover is the same in dark mode, its name in the theme's dark text ink", async () => {
  jest.mocked(useColorScheme).mockReturnValue("dark");
  try {
    mockParams = { mode: "full" };
    await state("inactive");
    await render(<SoloScreen />);
    const cover = screen.getByTestId("pause-cover");
    expect(cover).toHaveStyle({ backgroundColor: "#dcefe4" });
    expect(within(cover).getByText("Set")).toHaveStyle({ color: "#161a22" });
  } finally {
    jest.mocked(useColorScheme).mockReturnValue("light");
  }
});
