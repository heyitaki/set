import * as fb from "@react-native-firebase/auth";
import { dailySeed, setsOn } from "@set/core";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { AppState, Text as MockText } from "react-native";
import { startAccount } from "../account";
import { unstable_settings } from "../app/_layout";
import DailyScreen from "../app/daily";
import ResultsScreen from "../app/results/[id]";
import SoloScreen from "../app/solo/[mode]";
import { formatTime } from "../dates";
import { clearGames, dropQueued, gameIds, saveResult, type LocalResult } from "../db";
import { formatScore } from "../modes";

let mockParams: Record<string, string> = {};

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    Link: ({ children, testID }: { children: string; testID?: string }) => (
      <MockText testID={testID}>{children}</MockText>
    ),
    Redirect: ({ href }: { href: string }) => <MockText testID="redirect">{href}</MockText>,
    Stack: { Screen: () => null },
    router: { push: jest.fn(), replace: jest.fn() },
    useIsFocused: () => true,
    useLocalSearchParams: () => mockParams,
    // Focus once on mount, like a freshly opened screen.
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});

const { mockAuthState } =
  fb as unknown as typeof import("../../__mocks__/@react-native-firebase/auth");

let stopAccount = () => {};
/** Starts the account store as `uid`, or as a guest; the store outlives a test otherwise. */
function signIn(uid: string | null) {
  mockAuthState.setUser(uid);
  stopAccount = startAccount();
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  stopAccount();
  mockAuthState.setUser(null);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

let nextId = 0;
const daily = (seed: string, over: Partial<LocalResult> = {}): LocalResult => ({
  challengeId: null,
  durationMs: 83_000,
  events: [],
  id: `daily-${nextId++}`,
  localDate: seed.slice("daily:".length),
  meanMs: null,
  misses: 2,
  mode: "daily",
  score: 83_000,
  seed,
  startedAt: 1,
  uid: null,
  ...over,
});

/** Fetches answer `board` for the daily leaderboard; uploads are acked unseen. */
function serve(board: (url: string) => Promise<Response>) {
  global.fetch = (async (url: string) =>
    url.includes("/daily/")
      ? board(url)
      : Response.json(url.endsWith("/results") ? { acked: [] } : [])) as unknown as typeof fetch;
}

const mine = (r: object) => ({ ...r, uid: "me", username: "me" });
const me = { durationMs: 71_000, meanMs: null, misses: 0, rank: 1, receivedAt: 1, score: 71_000 };
const done = async () => Response.json({ entries: [mine(me)], me: mine(me) });
const fail = async () => Response.json({ error: "offline" }, { status: 500 });

test("across UTC midnight the screen moves to today on foregrounding and on Play", async () => {
  jest.useFakeTimers({ now: new Date("2026-11-23T23:59:00Z") });
  const listeners: ((s: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, l) => {
    listeners.push(l as (s: string) => void);
    return { remove: () => {} };
  });
  const paths: string[] = [];
  global.fetch = (async (url: string) => {
    if (url.includes("/daily/")) paths.push(url.replace(/^.*(?=\/daily\/)/, ""));
    return Response.json([]);
  }) as unknown as typeof fetch;
  mockAuthState.setUser("me");
  const stop = startAccount();
  await render(<DailyScreen />);
  // The title is the local date (4 PM in Los Angeles is UTC midnight); the board is the UTC day's.
  const at4 = formatTime(new Date("2026-11-24T00:00:00Z"));
  expect(screen.getByText("Nov 23")).toBeTruthy();
  expect(screen.getByText(`Next puzzle today at ${at4}`)).toBeTruthy();
  expect(paths.at(-1)).toBe("/daily/2026-11-23/leaderboard");

  jest.setSystemTime(new Date("2026-11-24T00:01:00Z"));
  await act(async () => listeners.forEach((l) => l("active")));
  expect(screen.getByText("Nov 23")).toBeTruthy();
  expect(screen.getByText(`Next puzzle tomorrow at ${at4}`)).toBeTruthy();
  expect(paths.at(-1)).toBe("/daily/2026-11-24/leaderboard");

  // Past local midnight: the same board, a new local date.
  jest.setSystemTime(new Date("2026-11-24T09:00:00Z"));
  await act(async () => listeners.forEach((l) => l("active")));
  expect(screen.getByText("Nov 24")).toBeTruthy();
  expect(screen.getByText(`Next puzzle today at ${at4}`)).toBeTruthy();

  jest.setSystemTime(new Date("2026-11-25T00:01:00Z"));
  await fireEvent.press(screen.getByTestId("daily-play"));
  expect(paths.at(-1)).toBe("/daily/2026-11-25/leaderboard");
  stop();
  expect(router.push).toHaveBeenCalledWith("/solo/daily");
});

test("a daily finished here shows its first result instead of Play, from the local records", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-01T12:00:00Z") });
  const seed = dailySeed(new Date());
  signIn(null);
  // Replays saved before replays were removed: the first attempt is the one shown, whatever
  // order the rows were stored in.
  saveResult(daily(seed, { durationMs: 60_000, score: 60_000, startedAt: 2 }));
  saveResult(daily(seed, { durationMs: 95_000, score: 95_000, startedAt: 1 }));
  await render(<DailyScreen />);
  expect(screen.queryByTestId("daily-play")).toBeNull();
  expect(screen.getByTestId("daily-result")).toHaveTextContent(
    formatScore("daily", { durationMs: 95_000, meanMs: null, misses: 2, score: 95_000 }),
  );
  expect(screen.getByTestId("daily-status")).toHaveTextContent("Done today, 2 misses");
  // A guest has no leaderboard: the local record alone decides.
  expect(screen.getByTestId("leaderboard-sign-in")).toBeTruthy();
});

test("a daily cleared by reset stats stays done, with no time to show", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-02T12:00:00Z") });
  signIn(null);
  saveResult(daily(dailySeed(new Date())));
  clearGames(gameIds());
  await render(<DailyScreen />);
  expect(screen.queryByTestId("daily-play")).toBeNull();
  expect(screen.queryByTestId("daily-result")).toBeNull();
  expect(screen.getByTestId("daily-status")).toHaveTextContent("Done today");
});

test("the server's own row marks a daily played on another device done, and its time wins", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-03T12:00:00Z") });
  // A later local game (say from before the server answered) is not the attempt that counts.
  saveResult(daily(dailySeed(new Date()), { durationMs: 99_000, score: 99_000, uid: "me" }));
  serve(async () => Response.json({ entries: [mine(me)], me: mine(me) }));
  signIn("me");
  await render(<DailyScreen />);
  await waitFor(() =>
    expect(screen.getByTestId("daily-result")).toHaveTextContent(formatScore("daily", me)),
  );
  expect(screen.queryByTestId("daily-play")).toBeNull();
});

test("signed in, Play waits for the server, and a failed or empty reply leaves it playable", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-04T12:00:00Z") });
  let answer: (r: Response) => void = () => {};
  serve(() => new Promise((resolve) => (answer = resolve)));
  signIn("me");
  await render(<DailyScreen />);
  expect(screen.queryByTestId("daily-play")).toBeNull();
  await act(async () => answer(Response.json({ entries: [], me: null })));
  expect(screen.getByTestId("leaderboard-empty")).toBeTruthy();
  expect(screen.getByTestId("daily-play")).toBeTruthy();
  await screen.unmount();

  serve(async () => Response.json({ error: "boom" }, { status: 500 }));
  await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy());
  expect(screen.getByTestId("daily-play")).toBeTruthy();
});

test("another account's game on a shared phone does not use up this player's daily", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-09T12:00:00Z") });
  saveResult(daily(dailySeed(new Date()), { uid: "someone-else" }));
  serve(async () => Response.json({ entries: [], me: null }));
  signIn("me");
  await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-play")).toBeTruthy());
  expect(screen.getByTestId("daily-status")).toHaveTextContent("Not played yet");
});

test("yesterday's leaderboard landing after midnight does not mark today done", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-05T23:59:00Z") });
  const listeners: ((s: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, l) => {
    listeners.push(l as (s: string) => void);
    return { remove: () => {} };
  });
  let late: ((r: Response) => void) | undefined;
  serve((url) =>
    url.includes("2026-12-05")
      ? new Promise((resolve) => (late = resolve))
      : Promise.resolve(Response.json({ entries: [], me: null })),
  );
  signIn("me");
  await render(<DailyScreen />);
  jest.setSystemTime(new Date("2026-12-06T00:01:00Z"));
  await act(async () => listeners.forEach((l) => l("active")));
  expect(late).toBeDefined();
  await act(async () => late!(Response.json({ entries: [mine(me)], me: mine(me) })));
  expect(screen.getByTestId("daily-play")).toBeTruthy();
  expect(screen.queryByTestId("daily-result")).toBeNull();
});

test("a screen left open on a done daily offers the next one at UTC midnight", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-10T23:59:59.500Z") });
  signIn(null);
  saveResult(daily(dailySeed(new Date())));
  await render(<DailyScreen />);
  expect(screen.queryByTestId("daily-play")).toBeNull();
  await act(async () => jest.advanceTimersByTime(1_000));
  expect(screen.getByTestId("daily-status")).toHaveTextContent("Not played yet");
  expect(screen.getByTestId("daily-play")).toBeTruthy();
});

test("the play route sends a played daily back to the Daily screen, deep link or seed link", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-07T12:00:00Z") });
  saveResult(daily(dailySeed(new Date())));
  saveResult(daily("daily:2026-11-01"));
  const links: Record<string, string>[] = [
    { mode: "daily" },
    { mode: "daily", seed: "daily:2026-11-01" },
  ];
  for (const params of links) {
    mockParams = params;
    await render(<SoloScreen />);
    expect(screen.getByTestId("redirect")).toHaveTextContent("/daily");
    expect(screen.queryAllByTestId(/^card-\d+$/)).toHaveLength(0);
    await screen.unmount();
  }
});

test("finishing today's daily opens Results, which offers no Play again", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-08T12:00:00Z") });
  mockParams = { mode: "daily" };
  await render(<SoloScreen />);
  const board = screen.getAllByTestId(/^card-\d+$/).map((el) => Number(el.props.testID.slice(5)));
  for (const set of setsOn(board)) {
    await act(() => jest.advanceTimersByTime(500));
    for (const id of set) await fireEvent(screen.getByTestId(`card-${id}`), "pressIn");
    await act(() => jest.advanceTimersByTime(0));
  }
  expect(screen.queryByTestId("redirect")).toBeNull();
  expect(router.replace).toHaveBeenCalledTimes(1);
  const id = jest.mocked(router.replace).mock.calls[0][0].toString().replace("/results/", "");
  await screen.unmount();

  mockParams = { id };
  await render(<ResultsScreen />);
  expect(screen.getByTestId("result-score")).toBeTruthy();
  expect(screen.queryByTestId("play-again")).toBeNull();
  await screen.unmount();

  // Other modes keep it.
  saveResult({ ...daily("full:ABCDEFGHJKMN"), id: "full-1", mode: "full" });
  mockParams = { id: "full-1" };
  await render(<ResultsScreen />);
  expect(screen.getByTestId("play-again")).toBeTruthy();
});

test("signing out drops the previous account's server row and offers Play", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-02T12:00:00Z") });
  serve(async () => Response.json({ entries: [mine(me)], me: mine(me) }));
  signIn("me");
  await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-result")).toBeTruthy());

  await act(async () => mockAuthState.setUser(null));
  expect(screen.getByTestId("leaderboard-sign-in")).toBeTruthy();
  expect(screen.queryByTestId("daily-result")).toBeNull();
  expect(screen.getByTestId("daily-status")).toHaveTextContent("Not played yet");
  expect(screen.getByTestId("daily-play")).toBeTruthy();
});

test("switching accounts hides Play until the new account answers", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-03T12:00:00Z") });
  serve(async () => Response.json({ entries: [], me: null }));
  signIn("me");
  await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-play")).toBeTruthy());

  let answer: (r: Response) => void = () => {};
  serve(() => new Promise((resolve) => (answer = resolve)));
  await act(async () => mockAuthState.setUser("other"));
  expect(screen.queryByTestId("daily-play")).toBeNull();
  await act(async () => answer(Response.json({ entries: [], me: null })));
  expect(screen.getByTestId("daily-play")).toBeTruthy();
});

test("a failed Friends reply keeps a known server completion", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-04T12:00:00Z") });
  serve(async (url) =>
    url.includes("tab=friends")
      ? Response.json({ error: "offline" }, { status: 500 })
      : Response.json({ entries: [mine(me)], me: mine(me) }),
  );
  signIn("me");
  await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-result")).toBeTruthy());

  await fireEvent.press(screen.getByTestId("leaderboard-tab-friends"));
  await waitFor(() => expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy());
  expect(screen.getByTestId("daily-result")).toHaveTextContent(formatScore("daily", me));
  expect(screen.getByTestId("daily-status")).toHaveTextContent("Done today, 0 misses");
  expect(screen.queryByTestId("daily-play")).toBeNull();
});

test("foregrounding rechecks the server and waits before offering Play", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-05T12:00:00Z") });
  const listeners: ((s: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, l) => {
    listeners.push(l as (s: string) => void);
    return { remove: () => {} };
  });
  const requests = jest.fn(async () => Response.json({ entries: [], me: null }));
  serve(requests);
  signIn("me");
  await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-play")).toBeTruthy());
  const initialRequests = requests.mock.calls.length;

  let answer: (r: Response) => void = () => {};
  requests.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  await act(async () => listeners.forEach((l) => l("background")));
  jest.setSystemTime(new Date("2030-01-05T12:01:00Z"));
  await act(async () => listeners.forEach((l) => l("active")));
  expect(screen.queryByTestId("daily-play")).toBeNull();
  expect(requests).toHaveBeenCalledTimes(initialRequests + 1);

  await act(async () => answer(Response.json({ entries: [mine(me)], me: mine(me) })));
  expect(screen.getByTestId("daily-result")).toHaveTextContent(formatScore("daily", me));
  expect(screen.queryByTestId("daily-play")).toBeNull();

  jest.setSystemTime(new Date("2030-01-05T12:02:00Z"));
  await act(async () => listeners.forEach((l) => l("active")));
  expect(screen.getByTestId("daily-result")).toHaveTextContent(formatScore("daily", me));
  await act(async () => answer(Response.json({ error: "offline" }, { status: 500 })));
  expect(screen.getByTestId("daily-result")).toHaveTextContent(formatScore("daily", me));
  expect(screen.queryByTestId("daily-play")).toBeNull();
});

test("the midnight timer re-arms after a refresh exactly at midnight", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-08T00:00:00Z") });
  const schedule = setTimeout;
  const midnights: (() => void)[] = [];
  jest.spyOn(global, "setTimeout").mockImplementation((callback, delay, ...args) => {
    if (delay === 86_400_000) midnights.push(callback as () => void);
    return schedule(callback, delay, ...args);
  });
  const paths: string[] = [];
  serve(async (url) => {
    paths.push(url);
    return Response.json({ entries: [], me: null });
  });
  signIn("me");
  await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-play")).toBeTruthy());
  expect(paths.at(-1)).toContain("/daily/2030-01-08/leaderboard");
  expect(midnights).toHaveLength(1);

  jest.setSystemTime(new Date("2030-01-09T00:00:00Z"));
  await act(async () => midnights[0]());
  expect(paths.at(-1)).toContain("/daily/2030-01-09/leaderboard");
  expect(midnights).toHaveLength(2);

  jest.setSystemTime(new Date("2030-01-10T00:00:00Z"));
  await act(async () => midnights[1]());
  expect(paths.at(-1)).toContain("/daily/2030-01-10/leaderboard");
});

test("a cold daily link can go Home after Results replaces it", async () => {
  const { Stack: NavigationStack, router: navigation } =
    jest.requireActual<typeof import("expo-router")>("expo-router");
  saveResult(daily("daily:2030-02-01", { id: "cold-daily" }));
  mockParams = { id: "cold-daily" };
  const view = await renderRouter(
    {
      _layout: { default: () => <NavigationStack />, unstable_settings },
      index: () => <MockText>Home</MockText>,
      "solo/[mode]": () => <MockText>Solo</MockText>,
      "results/[id]": ResultsScreen,
    },
    { initialUrl: "/solo/daily" },
  );
  expect(view.getPathname()).toBe("/solo/daily");
  await act(() => navigation.replace("/results/cold-daily"));
  expect(view.getPathname()).toBe("/results/cold-daily");
  expect(screen.getByTestId("result-score")).toBeTruthy();
  expect(screen.queryByTestId("play-again")).toBeNull();
  expect(navigation.canGoBack()).toBe(true);
  await act(() => navigation.back());
  expect(view.getPathname()).toBe("/");
});

test("switching away and back keeps a known completion through a failed request", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-11T12:00:00Z") });
  serve(done);
  signIn("me");
  await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-result")).toBeTruthy());

  serve(fail);
  await act(async () => mockAuthState.setUser("other"));
  expect(screen.queryByTestId("daily-result")).toBeNull();
  expect(screen.getByTestId("daily-play")).toBeTruthy();

  await act(async () => mockAuthState.setUser("me"));
  expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy();
  expect(screen.getByTestId("daily-result")).toHaveTextContent(formatScore("daily", me));
  expect(screen.queryByTestId("daily-play")).toBeNull();
});

test("reopening the Daily keeps a known completion through a failed request", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-12T12:00:00Z") });
  serve(done);
  signIn("me");
  const first = await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-result")).toBeTruthy());
  await first.unmount();

  // Settings, where accounts switch, is reached only by leaving the Daily.
  serve(fail);
  await act(async () => mockAuthState.setUser("other"));
  const second = await render(<DailyScreen />);
  expect(screen.queryByTestId("daily-result")).toBeNull();
  expect(screen.getByTestId("daily-play")).toBeTruthy();
  await second.unmount();

  await act(async () => mockAuthState.setUser("me"));
  await render(<DailyScreen />);
  expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy();
  expect(screen.getByTestId("daily-result")).toHaveTextContent(formatScore("daily", me));
  expect(screen.queryByTestId("daily-play")).toBeNull();
});

test("yesterday's known completion does not mark today done when today's request fails", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-13T23:59:59.500Z") });
  serve(done);
  signIn("me");
  await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-result")).toBeTruthy());

  serve(fail);
  await act(async () => jest.advanceTimersByTime(1_000));
  expect(screen.queryByTestId("daily-result")).toBeNull();
  expect(screen.getByTestId("daily-play")).toBeTruthy();
});

test("deleting the account forgets its known completion", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-15T12:00:00Z") });
  serve(done);
  signIn("me");
  const view = await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-result")).toBeTruthy());
  await view.unmount();

  // The Firebase user can survive the deletion and sign in again.
  dropQueued("me");
  serve(fail);
  await render(<DailyScreen />);
  expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy();
  expect(screen.queryByTestId("daily-result")).toBeNull();
  expect(screen.getByTestId("daily-play")).toBeTruthy();
});

test("deleting another account keeps a known completion through a failed request", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-17T12:00:00Z") });
  serve(done);
  signIn("me");
  await render(<DailyScreen />);
  expect(screen.getByTestId("daily-result")).toBeTruthy();

  serve(fail);
  await act(async () => mockAuthState.setUser("other"));
  dropQueued("other");
  await act(async () => mockAuthState.setUser("me"));
  expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy();
  expect(screen.getByTestId("daily-result")).toHaveTextContent(formatScore("daily", me));
  expect(screen.queryByTestId("daily-play")).toBeNull();
});

test("a reply from before deletion cannot restore a completion on the next sign-in", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-18T12:00:00Z") });
  let answer!: (r: Response) => void;
  serve(() => new Promise((resolve) => (answer = resolve)));
  signIn("me");
  await render(<DailyScreen />);

  // Firebase can still be waiting for confirmation when the reply arrives.
  dropQueued("me");
  serve(fail);
  await act(async () => answer(await done()));
  await act(async () => mockAuthState.setUser(null));
  await act(async () => mockAuthState.setUser("me"));
  expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy();
  expect(screen.queryByTestId("daily-result")).toBeNull();
  expect(screen.getByTestId("daily-play")).toBeTruthy();
});

test("a row that only a later reply for the same refresh holds still shows", async () => {
  jest.useFakeTimers({ now: new Date("2030-01-16T12:00:00Z") });
  serve(async () => Response.json({ entries: [], me: null }));
  signIn("me");
  await render(<DailyScreen />);
  await waitFor(() => expect(screen.getByTestId("daily-play")).toBeTruthy());

  serve(done);
  await fireEvent.press(screen.getByTestId("leaderboard-tab-friends"));
  await waitFor(() => expect(screen.getByTestId("daily-result")).toBeTruthy());
  expect(screen.queryByTestId("daily-play")).toBeNull();
});
