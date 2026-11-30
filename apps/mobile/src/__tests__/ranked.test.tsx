import * as fb from "@react-native-firebase/auth";
import { isSet, isSetRounds, LOCKOUT_MS, replay, setsOn, thirdCardRounds } from "@set/core";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { AppState, type AppStateStatus, type NativeEventSubscription } from "react-native";
import type * as ApiModule from "../api";
import type * as SoloRoute from "../app/solo/[mode]";
import type * as Clock from "../clock";
import { getResult, type LocalResult } from "../db";
import type * as Game from "../game/useBoardGame";
import { GATHER_MS } from "../gather";
import { formatClock } from "../modes";

const listeners: ((s: AppStateStatus) => void)[] = [];
jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
  listeners.push(fn);
  return { remove: () => {} } as NativeEventSubscription;
});
const { rankedClock } = jest.requireActual<typeof Clock>("../clock");
const { useBoardGame } = jest.requireActual<typeof Game>("../game/useBoardGame");
const { default: SoloScreen } = jest.requireActual<typeof SoloRoute>("../app/solo/[mode]");

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: () => null,
  Stack: { Screen: () => null },
  router: { replace: jest.fn() },
  useIsFocused: () => true,
  useLocalSearchParams: () => mockParams,
}));

const { mockAuthState } =
  fb as unknown as typeof import("../../__mocks__/@react-native-firebase/auth");
const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const state = (s: AppStateStatus) => act(() => listeners.forEach((fn) => fn(s)));
const challenge = "ABCDEFGH";
const code = "ABCDEFGHJKMN";
let testId = 0;
let startReply: () => Promise<Response>;
let starts: { path: string; method: string | undefined; resultId: string; seed: string }[];
const originalFetch = global.fetch;

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date("2026-11-29T12:00:00Z").getTime() + testId++ * 86_400_000 });
  await state("active");
  mockAuthState.setUser(`ranked-${testId}`);
  jest.mocked(router.replace).mockClear();
  starts = [];
  startReply = async () => new Response(null, { status: 204 });
  global.fetch = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const path = String(input);
    if (path.endsWith("/start")) {
      const body = JSON.parse(String(init?.body)) as { resultId: string; seed: string };
      starts.push({ path, method: init?.method, resultId: body.resultId, seed: body.seed });
      return startReply();
    }
    if (path.endsWith("/results")) {
      const body = JSON.parse(String(init?.body)) as { results: { id: string }[] };
      return Response.json({ acked: body.results.map((r) => r.id) });
    }
    return Response.json({});
  });
});

afterEach(async () => {
  await cleanup();
  await state("active");
  mockAuthState.setUser(null);
  global.fetch = originalFetch;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function params(mode: string, ranked = true) {
  const date = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  mockParams = { mode, seed: mode === "daily" ? `daily:${date}` : `${mode}:${code}` };
  if (ranked && mode !== "daily") mockParams.challenge = challenge;
}

const boardIds = () =>
  screen.getAllByTestId(/^card-\d+$/).map((el) => Number(String(el.props.testID).slice(5)));

async function take(cards: number[]) {
  for (const id of cards) await fireEvent(screen.getByTestId(`card-${id}`), "pressIn");
}

async function finishFixed() {
  const sets = setsOn(boardIds());
  for (const cards of sets) {
    await advance(1000);
    await take(cards);
  }
  await advance(0);
  return sets.length;
}

async function answerIsSet(round: number) {
  const yes = isSetRounds(mockParams.seed)[round].isSet;
  await fireEvent(screen.getByTestId(yes ? "answer-yes" : "answer-no"), "touchStart");
}

function saved(): LocalResult {
  expect(router.replace).toHaveBeenCalledTimes(1);
  const path = String(jest.mocked(router.replace).mock.calls[0][0]);
  const result = getResult(path.replace("/results/", ""));
  expect(result).not.toBeNull();
  expect(replay(result!.mode, result!.seed, result!.events)).toMatchObject({ ok: true });
  return result!;
}

test.each(["daily", "findall", "isset", "third"])(
  "%s sends one start using the id saved at finish",
  async (mode) => {
    params(mode);
    await render(<SoloScreen />);
    expect(starts).toHaveLength(1);
    expect(starts[0].method).toBe("POST");
    expect(starts[0].seed).toBe(mockParams.seed);
    expect(
      starts[0].path.endsWith(
        mode === "daily"
          ? `/daily/${mockParams.seed.slice(6)}/start`
          : `/challenges/${challenge}/start`,
      ),
    ).toBe(true);
    if (mode === "isset" || mode === "third") {
      for (let round = 0; round < 20; round++) {
        await advance(1000);
        if (mode === "isset") await answerIsSet(round);
        else {
          const id = thirdCardRounds(mockParams.seed)[round].answer;
          await fireEvent(screen.getByTestId(`card-${id}`), "pressIn");
        }
      }
      await advance(0);
    } else await finishFixed();
    expect(saved().id).toBe(starts[0].resultId);
    expect(starts).toHaveLength(1);
  },
);

test.each(["daily", "findall", "isset"])("a guest %s sends no start", async (mode) => {
  // A guest's api() call would throw before fetch, so watch api itself.
  const call = jest.spyOn(jest.requireActual<typeof ApiModule>("../api"), "api");
  mockAuthState.setUser(null);
  params(mode);
  await render(<SoloScreen />);
  await advance(1000);
  expect(call.mock.calls.filter(([path]) => path.endsWith("/start"))).toEqual([]);
});

test.each(["full", "findall", "trial60", "trial180", "isset", "third"])(
  "practice %s sends no start",
  async (mode) => {
    params(mode, false);
    await render(<SoloScreen />);
    await advance(1000);
    expect(starts).toEqual([]);
  },
);

test("an invalid challenge param sends no start and keeps the practice clock", async () => {
  params("findall");
  mockParams.challenge = "invalid";
  await render(<SoloScreen />);
  await state("background");
  await advance(20_000);
  await state("active");
  expect(starts).toEqual([]);
  expect(screen.getByTestId("game-clock")).toHaveTextContent(/^0:00$/);
});

test("the already-played Daily redirect sends no start", async () => {
  params("daily");
  const view = await render(<SoloScreen />);
  await finishFixed();
  await view.unmount();
  starts = [];
  await render(<SoloScreen />);
  expect(screen.queryByTestId("board")).toBeNull();
  expect(starts).toEqual([]);
});

test.each(["pending", "rejected", "server error"])(
  "a %s start never blocks play, saving, or upload and is not retried",
  async (reply) => {
    startReply =
      reply === "pending"
        ? () => new Promise<Response>(() => {})
        : reply === "rejected"
          ? async () => {
              throw new Error("offline");
            }
          : async () => Response.json({ error: "down" }, { status: 500 });
    params("findall");
    await render(<SoloScreen />);
    expect(screen.getByTestId("board")).toBeTruthy();
    await finishFixed();
    expect(saved().id).toBe(starts[0].resultId);
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/results$/),
      expect.anything(),
    );
    await advance(10_000);
    expect(starts).toHaveLength(1);
  },
);

test.each(["daily", "findall"])(
  "%s includes time away in its HUD, events and saved duration and still covers the board",
  async (mode) => {
    params(mode);
    await render(<SoloScreen />);
    await advance(1000);
    await state("inactive");
    expect(screen.getByTestId("pause-cover")).toBeTruthy();
    await state("background");
    await advance(20_000);
    await state("active");
    await advance(1000);
    expect(screen.queryByTestId("pause-cover")).toBeNull();
    expect(screen.getByTestId("game-clock")).toHaveTextContent(/^0:22$/);
    const count = await finishFixed();
    expect(saved()).toMatchObject({ durationMs: 22_000 + count * 1000 });
    expect(saved().events[0]).toMatchObject({ t: 23_000 });
  },
);

test("a ranked drill includes time away in its HUD, events and saved duration", async () => {
  params("isset");
  await render(<SoloScreen />);
  await advance(1000);
  await state("background");
  await advance(20_000);
  await state("active");
  await advance(1000);
  expect(screen.getByTestId("game-clock")).toHaveTextContent(/^0:22$/);
  for (let round = 0; round < 20; round++) {
    await advance(1000);
    await answerIsSet(round);
  }
  await advance(0);
  expect(saved()).toMatchObject({ durationMs: 42_000 });
  expect(saved().events[0]).toMatchObject({ t: 23_000 });
  expect(screen.getByTestId("game-clock")).toHaveTextContent(/^0:42$/);
});

test("a guest ranked trial ends at exactly 60 seconds even while away", async () => {
  mockAuthState.setUser(null);
  params("trial60");
  await render(<SoloScreen />);
  await advance(2000);
  await state("background");
  await advance(60_000);
  await advance(0);
  expect(saved().durationMs).toBe(60_000);
  expect(starts).toEqual([]);
});

test("a ranked board's lockout deadline is fixed at the miss in performance time", async () => {
  await advance(10_000);
  const { result, rerender } = await renderHook(() =>
    useBoardGame("findall", `findall:${code}`, jest.fn(), "ranked-miss", true),
  );
  jest.setSystemTime(Date.now() + 60_000);
  await advance(50);
  const [a, b, ...rest] = result.current.board;
  const cards = [a, b, rest.find((c) => !isSet(a, b, c))!];
  for (const id of cards) await act(() => result.current.tap(id));
  const deadline = performance.now() + LOCKOUT_MS;
  expect(result.current.lockoutUntil).toBe(deadline);
  await advance(1000);
  await rerender({});
  expect(result.current.lockoutUntil).toBe(deadline);
  await act(() => result.current.tap(a));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([]);
  await state("background");
  await advance(3000);
  await state("active");
  expect(result.current.lockoutUntil).toBe(deadline);
  await act(() => result.current.tap(a));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([a]);
});

test("a ranked board refuses taps under the lockout overlay after device sleep", async () => {
  const { result } = await renderHook(() =>
    useBoardGame("findall", `findall:${code}`, jest.fn(), "ranked-sleep", true),
  );
  await advance(500);
  const [a, b, ...rest] = result.current.board;
  for (const id of [a, b, rest.find((c) => !isSet(a, b, c))!])
    await act(() => result.current.tap(id));
  // Sleep: the game clock passes the lockout, the overlay's performance-time deadline does not.
  jest.setSystemTime(Date.now() + 5000);
  await act(() => result.current.tap(a));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([]);
  await advance(LOCKOUT_MS);
  await act(() => result.current.tap(a));
  await advance(GATHER_MS);
  expect(result.current.selected).toEqual([a]);
});

test("a ranked drill shares its clock's high-water mark between HUD ticks and answers", async () => {
  params("isset");
  await render(<SoloScreen />);
  await advance(1000);
  await answerIsSet(0);
  const awake = performance.now();
  jest.setSystemTime(Date.now() + 60_000);
  expect(performance.now()).toBe(awake);
  await advance(100);
  expect(screen.getByTestId("game-clock")).toHaveTextContent(/^1:01$/);
  jest.setSystemTime(Date.now() - 60_000);
  await answerIsSet(1);
  await advance(62_000);
  for (let round = 2; round < 20; round++) {
    await advance(1000);
    await answerIsSet(round);
  }
  const readout = screen.getByTestId("game-clock").props.children as string;
  await advance(0);
  const r = saved();
  expect(r.events.slice(0, 2)).toMatchObject([{ t: 1000 }, { t: 61_100 }]);
  expect(r.durationMs).toBe(81_100);
  expect(readout).toBe(formatClock(r.durationMs / 1000));
});

test("device sleep ends a ranked trial on its next tick at exactly its length", async () => {
  params("trial60");
  await render(<SoloScreen />);
  const awake = performance.now();
  jest.setSystemTime(Date.now() + 60_000);
  expect(performance.now()).toBe(awake);
  expect(router.replace).not.toHaveBeenCalled();
  await advance(100);
  await advance(1);
  expect(saved().durationMs).toBe(60_000);
});

test("a board log counts sleep and stays non-decreasing after a clock set-back", async () => {
  params("findall");
  await render(<SoloScreen />);
  const sets = setsOn(boardIds());
  jest.setSystemTime(Date.now() + 60_000);
  await take(sets[0]);
  jest.setSystemTime(Date.now() - 60_000);
  await take(sets[0]);
  await advance(61_000);
  for (const cards of sets.slice(1)) {
    await take(cards);
    await advance(1000);
  }
  await advance(0);
  const r = saved();
  expect(r.events.slice(0, 3)).toMatchObject([{ t: 60_000 }, { t: 60_000 }, { t: 61_000 }]);
  expect(r.durationMs).toBe(60_000 + (sets.length - 1) * 1000);
});

test("rankedClock counts at least awake time after sleep and a set-back within one game", () => {
  let awake = 1000;
  jest.spyOn(performance, "now").mockImplementation(() => awake);
  const now = rankedClock();
  expect(now()).toBe(0);
  jest.setSystemTime(Date.now() + 60_000);
  expect(now()).toBe(60_000);
  jest.setSystemTime(Date.now() - 120_000);
  awake += 10_000;
  expect(now()).toBe(60_000);
  awake += 60_000;
  expect(now()).toBe(70_000);
});

test("a rankedClock made after earlier sleep starts at zero and keeps counting after a set-back", () => {
  let awake = 1000;
  jest.spyOn(performance, "now").mockImplementation(() => awake);
  const earlier = rankedClock();
  jest.setSystemTime(Date.now() + 3_600_000);
  expect(earlier()).toBe(3_600_000);
  const now = rankedClock();
  expect(now()).toBe(0);
  jest.setSystemTime(Date.now() - 30_000);
  awake += 1000;
  expect(now()).toBe(1000);
});
