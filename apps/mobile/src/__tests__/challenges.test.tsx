import * as fb from "@react-native-firebase/auth";
import { findAllBoard, setsOn } from "@set/core";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { Text as MockText } from "react-native";
import { startAccount } from "../account";
import { redirectSystemPath } from "../app/+native-intent";
import ChallengeScreen from "../app/c/[id]/index";
import SoloScreen from "../app/solo/[mode]";
import StartScreen from "../app/start/[mode]";
import { Leaderboard } from "../components/Leaderboard";
import { getResult, saveResult } from "../db";
import { linkPath } from "../links";
import { syncResults } from "../sync";

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Link: ({ children, testID }: { children: string; testID?: string }) => (
    <MockText testID={testID}>{children}</MockText>
  ),
  Redirect: () => null,
  Stack: { Screen: () => null },
  router: { push: jest.fn(), replace: jest.fn() },
  useIsFocused: () => true,
  useLocalSearchParams: () => mockParams,
}));

const { mockAuthState } =
  fb as unknown as typeof import("../../__mocks__/@react-native-firebase/auth");

type Call = { auth: string | undefined; url: string };
let calls: Call[];
let routes: Record<string, () => Response>;

async function fakeServer(url: string, init: RequestInit = {}) {
  const path = url.replace(/^https?:\/\/[^/]+/, "");
  calls.push({ auth: (init.headers as Record<string, string>)?.Authorization, url: path });
  if (path === "/me") return Response.json({ username: "me", usernameChangedAt: null });
  const route = routes[path];
  return route ? route() : Response.json({ error: "not_found" }, { status: 404 });
}

const entry = (rank: number, uid: string, durationMs: number) => ({
  durationMs,
  meanMs: null,
  misses: 0,
  rank,
  receivedAt: 0,
  score: durationMs,
  uid,
  username: uid,
});

const flush = () => act(async () => {});

let stopAccount: () => void;
beforeEach(() => {
  calls = [];
  routes = {};
  global.fetch = fakeServer as unknown as typeof fetch;
  jest.mocked(router.push).mockClear();
  jest.mocked(router.replace).mockClear();
  mockAuthState.setUser(null);
  stopAccount = startAccount();
});
afterEach(() => stopAccount());

test("shared links resolve from both URL forms; other URLs pass through", () => {
  for (const url of [
    "https://akshath.me/set/c/ABCDEFGH",
    "set://c/ABCDEFGH",
    "https://akshath.me/set/c/ABCDEFGH/?utm_source=share",
    "/c/ABCDEFGH",
  ]) {
    expect(linkPath(url)).toBe("/c/ABCDEFGH");
  }
  expect(linkPath("https://akshath.me/set/r/QX7K")).toBe("/r/QX7K");
  expect(linkPath("set://r/QX7K")).toBe("/r/QX7K");
  expect(linkPath("https://akshath.me/set/u/sam_1")).toBe("/u/sam_1");
  expect(linkPath("set://u/sam_1")).toBe("/u/sam_1");
  expect(redirectSystemPath({ initial: true, path: "set://c/ABCDEFGH" })).toBe("/c/ABCDEFGH");
  expect(linkPath("set://dev/seed/findall:ABCDEFGHJKMN")).toBe(
    "set://dev/seed/findall:ABCDEFGHJKMN",
  );
  expect(linkPath("https://other.example/c/ABCDEFGH")).toBe("https://other.example/c/ABCDEFGH");
  expect(linkPath("https://akshath.me/set/c/ABCDEFGH/extra")).toBe(
    "https://akshath.me/set/c/ABCDEFGH/extra",
  );
});

test("a guest opening a challenge link fetches it without a token and plays its exact seed", async () => {
  const seed = "findall:ABCDEFGHJKMN";
  routes["/challenges/ABCDEFGH"] = () =>
    Response.json({ creator: "sam", id: "ABCDEFGH", mode: "findall", seed, url: "" });
  mockParams = { id: "ABCDEFGH" };
  await render(<ChallengeScreen />);
  await flush();

  expect(calls).toEqual([{ auth: undefined, url: "/challenges/ABCDEFGH" }]);
  expect(screen.getByTestId("challenge-mode")).toHaveTextContent("Find all");
  expect(screen.getByText("From sam")).toBeTruthy();
  expect(screen.getByTestId("leaderboard-sign-in")).toBeTruthy();

  await fireEvent.press(screen.getByTestId("challenge-play"));
  expect(router.push).toHaveBeenCalledWith(
    `/solo/findall?seed=${encodeURIComponent(seed)}&challenge=ABCDEFGH`,
  );
  // Sending needs an account (req 15).
  await fireEvent.press(screen.getByTestId("challenge-send"));
  expect(router.push).toHaveBeenLastCalledWith("/sign-in");
});

test("an unknown challenge id shows the not-found message", async () => {
  mockParams = { id: "ZZZZZZZZ" };
  await render(<ChallengeScreen />);
  await flush();
  expect(screen.getByTestId("challenge-error")).toHaveTextContent("No challenge with that link");
});

test("a game played from a challenge link records the challenge id", async () => {
  jest.useFakeTimers();
  try {
    const seed = "findall:ABCDEFGHJKMN";
    mockParams = { challenge: "ABCDEFGH", mode: "findall", seed };
    await render(<SoloScreen />);
    for (const set of setsOn(findAllBoard(seed).board)) {
      await act(() => jest.advanceTimersByTime(500));
      for (const id of set) await fireEvent(screen.getByTestId(`card-${id}`), "pressIn");
    }
    // The save and the navigation leave the last touch, so its haptic goes first.
    expect(router.replace).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(0));
    const id = String(jest.mocked(router.replace).mock.calls[0][0]).replace("/results/", "");
    expect(getResult(id)).toMatchObject({ challengeId: "ABCDEFGH", seed, uid: null });
  } finally {
    jest.useRealTimers();
  }
});

test("a guest tapping Challenge a friend gets the sign-in screen", async () => {
  mockParams = { mode: "full" };
  await render(<StartScreen />);
  await fireEvent.press(screen.getByTestId("start-challenge"));
  expect(router.push).toHaveBeenCalledWith("/sign-in");
  expect(calls).toEqual([]);
});

test("a signed-in Challenge a friend creates a fresh challenge and opens the friend picker", async () => {
  mockAuthState.setUser("me");
  routes["/challenges"] = () =>
    Response.json({ id: "QRSTUVWX", mode: "trial60", seed: "trial60:X", url: "" });
  mockParams = { mode: "trial60" };
  await render(<StartScreen />);
  await fireEvent.press(screen.getByTestId("start-challenge"));
  await flush();
  expect(calls.find((c) => c.url === "/challenges")?.auth).toBe("Bearer token-me");
  expect(router.push).toHaveBeenCalledWith("/c/QRSTUVWX/send");
  // The challenge screen, with its Play button, sits under the picker.
  expect(router.replace).toHaveBeenCalledWith("/c/QRSTUVWX");
});

test("daily leaderboard renders entries, the caller's row below the top, and the friends tab", async () => {
  mockAuthState.setUser("me");
  const path = "/daily/2026-11-23/leaderboard";
  routes[path] = () =>
    Response.json({
      entries: [entry(1, "ana", 41_200), entry(2, "bo", 65_000)],
      me: entry(57, "me", 120_000),
    });
  routes[`${path}?tab=friends`] = () =>
    Response.json({ entries: [entry(1, "me", 120_000)], me: entry(1, "me", 120_000) });
  await render(<Leaderboard mode="daily" path={path} />);
  await flush();

  expect(screen.getByTestId("leaderboard-row-1")).toHaveTextContent("1ana0:41.2");
  expect(screen.getByTestId("leaderboard-row-2")).toHaveTextContent("2bo1:05.0");
  expect(screen.getByTestId("leaderboard-row-57")).toHaveTextContent("57me2:00.0");

  await fireEvent.press(screen.getByTestId("leaderboard-tab-friends"));
  await flush();
  expect(calls.at(-1)).toEqual({ auth: "Bearer token-me", url: `${path}?tab=friends` });
  expect(screen.getByTestId("leaderboard-row-1")).toHaveTextContent("1me2:00.0");
  expect(screen.queryByTestId("leaderboard-row-57")).toBeNull();
});

test("a mounted leaderboard refetches once an uploaded result is acknowledged", async () => {
  mockAuthState.setUser("me");
  const path = "/daily/2026-11-23/leaderboard";
  let entries = [entry(1, "ana", 41_200)];
  routes[path] = () => Response.json({ entries, me: null });
  routes["/results"] = () => Response.json({ acked: ["lb-1"] });
  await render(<Leaderboard mode="daily" path={path} />);
  await flush();
  expect(screen.queryByTestId("leaderboard-row-2")).toBeNull();

  entries = [...entries, entry(2, "me", 50_000)];
  saveResult({
    challengeId: null,
    durationMs: 50_000,
    events: [],
    id: "lb-1",
    localDate: "2026-11-23",
    meanMs: null,
    misses: 0,
    mode: "daily",
    score: 50_000,
    seed: "daily:2026-11-23",
    startedAt: 1,
    uid: "me",
  });
  await act(() => syncResults());
  await flush();
  expect(screen.getByTestId("leaderboard-row-2")).toHaveTextContent("2me0:50.0");
});

test("challenge leaderboards show the mode's metric, and an empty board says so", async () => {
  mockAuthState.setUser("me");
  routes["/challenges/ABCDEFGH/leaderboard"] = () =>
    Response.json({ entries: [{ ...entry(1, "ana", 60_000), score: 14 }], me: null });
  routes["/challenges/EMPTYXYZ/leaderboard"] = () => Response.json({ entries: [], me: null });
  await render(<Leaderboard mode="trial60" path="/challenges/ABCDEFGH/leaderboard" />);
  await flush();
  expect(screen.getByTestId("leaderboard-row-1")).toHaveTextContent("1ana14 sets");

  await render(<Leaderboard mode="trial60" path="/challenges/EMPTYXYZ/leaderboard" />);
  await flush();
  expect(screen.getByTestId("leaderboard-empty")).toBeTruthy();
});
