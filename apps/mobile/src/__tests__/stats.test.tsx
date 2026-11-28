import * as fb from "@react-native-firebase/auth";
import { emptyTypeStats, weaknessProfile } from "@set/core";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, Text as MockText } from "react-native";
import { startAccount } from "../account";
import Home from "../app/index";
import SettingsScreen from "../app/settings";
import StatsScreen from "../app/stats";
import { localDate, playedDates, saveMultiplayerGame } from "../db";
import type { Stats } from "../stats";

jest.mock("expo-router", () => ({
  Link: ({ children, testID }: { children: string; testID?: string }) => (
    <MockText testID={testID}>{children}</MockText>
  ),
  Stack: { Screen: () => null },
  router: { push: jest.fn() },
  useIsFocused: () => true,
}));

const { mockAuthState } =
  fb as unknown as typeof import("../../__mocks__/@react-native-firebase/auth");

const EMPTY = "Play a game to start tracking";
const today = localDate(new Date());

const emptyStats: Stats = {
  activity: [],
  multiplayer: { games: 0, rating: null, ratingHistory: [], setsPerGame: null, wins: 0 },
  trends: [],
  weakness: weaknessProfile(emptyTypeStats()),
};

function fixtureStats(): Stats {
  const types = emptyTypeStats();
  for (let m = 1; m < 16; m++)
    Object.assign(types[m], { opportunities: 40, takes: 30, totalMs: 60_000 });
  // Mask 1 (fill only) is weak: 10 of 40 against an overall rate near 0.72.
  Object.assign(types[1], { takes: 10, totalMs: 40_000 });
  Object.assign(types[6], { drillAttempts: 10, drillCorrect: 7, drillMs: 15_000 });
  const row = (mode: string, localDate: string, over: object) => ({
    avgDurationMs: null,
    avgMeanMs: null,
    avgScore: null,
    games: 2,
    localDate,
    maxScore: null,
    minDurationMs: null,
    minMeanMs: null,
    mode,
    ...over,
  });
  return {
    activity: [
      { games: 3, localDate: today },
      { games: 1, localDate: "2000-01-01" },
    ],
    multiplayer: {
      games: 4,
      rating: 12,
      ratingHistory: [
        { at: 1, rating: 0 },
        { at: 2, rating: 12 },
      ],
      setsPerGame: 5.25,
      wins: 1,
    },
    trends: [
      row("full", "2026-11-01", { avgDurationMs: 300_000, minDurationMs: 240_000 }),
      row("full", "2026-11-02", { avgDurationMs: 250_000, minDurationMs: 200_000 }),
      row("isset", "2026-11-02", { avgMeanMs: 1500, avgScore: 15, maxScore: 18, minMeanMs: 1200 }),
      row("multiplayer", "2026-11-02", { avgScore: 4.5, maxScore: 6 }),
    ],
    weakness: weaknessProfile(types),
  };
}

let reply: Stats;
let stopAccount: () => void;
beforeEach(() => {
  global.fetch = (async (url: string) => {
    if (url.endsWith("/me")) return Response.json({ username: "me", usernameChangedAt: null });
    if (url.endsWith("/stats")) return Response.json(reply);
    return Response.json({ error: "not_found" }, { status: 404 });
  }) as unknown as typeof fetch;
  mockAuthState.setUser(null);
  stopAccount = startAccount();
});
afterEach(() => stopAccount());

const flush = () => act(async () => {});

async function signedInStats(stats: Stats) {
  reply = stats;
  await act(async () => mockAuthState.setUser("me"));
  await render(<StatsScreen />);
  await flush();
}

const openTab = (tab: string) => fireEvent.press(screen.getByTestId(`stats-tab-${tab}`));

test("guests see the sign-in teaser and no tabs", async () => {
  await render(<StatsScreen />);
  expect(screen.getByText("Sign in to see your stats")).toBeTruthy();
  expect(screen.getByTestId("stats-sign-in")).toBeTruthy();
  expect(screen.queryByTestId("stats-tab-trends")).toBeNull();
});

test("home header trades the sign-in pill for stats as the account changes", async () => {
  reply = emptyStats;
  await render(<Home />);
  // Header buttons in render order, so the last one is the rightmost.
  const ids = ["sign-in", "stats", "friends", "settings"];
  type Node = { props: { testID?: string }; children: (Node | string)[] | null };
  const walk = (n: Node | string): string[] =>
    typeof n === "string"
      ? []
      : [
          ...(ids.includes(n.props.testID ?? "") ? [n.props.testID!] : []),
          ...(n.children ?? []).flatMap(walk),
        ];
  const header = () => walk(screen.toJSON() as Node);
  expect(header()).toEqual(["sign-in", "settings"]);

  await act(async () => mockAuthState.setUser("me"));
  await flush();
  expect(header()).toEqual(["stats", "friends", "settings"]);

  await act(async () => mockAuthState.setUser(null));
  expect(header()).toEqual(["sign-in", "settings"]);
});

test("every tab shows the empty state with no data", async () => {
  await signedInStats(emptyStats);
  for (const tab of ["trends", "weakness", "multiplayer", "activity"]) {
    await act(async () => openTab(tab));
    expect(screen.getByText(EMPTY)).toBeTruthy();
  }
});

test("tabs render fixture data", async () => {
  await signedInStats(fixtureStats());

  // Trends: each mode with rows charts its primary metric; drills chart accuracy and mean ms.
  expect(screen.getByTestId("trend-full-time")).toBeTruthy();
  expect(screen.getByTestId("trend-full-time")).toHaveTextContent(
    /Best ever: 3:20\.0\s*Last played Nov 2(, 2026)?: best 3:20\.0, average 4:10\.0 \(2 games\)/,
  );
  expect(screen.getByTestId("trend-isset-accuracy")).toBeTruthy();
  expect(screen.getByTestId("trend-isset-accuracy")).toHaveTextContent(/best 90%, average 75%/);
  expect(screen.getByTestId("trend-isset-answer-time")).toBeTruthy();
  expect(screen.getByTestId("trend-multiplayer-sets-per-game")).toBeTruthy();
  expect(screen.queryByTestId("trend-trial60-sets")).toBeNull();

  await act(async () => openTab("weakness"));
  expect(screen.getByTestId("weakness-1")).toBeTruthy();
  expect(screen.getByTestId("weakness-1")).toHaveTextContent(/Only fill differs.*Weak/);
  expect(screen.getByText(/Found 25% of 40 chances/)).toBeTruthy();
  expect(screen.getByText(/Drills: 70% right, 1\.5 s per answer/)).toBeTruthy();
  expect(screen.getByTestId("practice-1-findall")).toBeTruthy();
  expect(screen.getByTestId("practice-1-third")).toBeTruthy();

  await act(async () => openTab("multiplayer"));
  expect(screen.getByTestId("stats-multiplayer")).toHaveTextContent(
    /Games played\s*4\s*Wins\s*1 \(25%\)\s*Sets per game\s*5\.3\s*Rating\s*12/,
  );
  expect(screen.getByTestId("stats-rating")).toHaveTextContent("12");
  expect(screen.getByTestId("rating-history")).toBeTruthy();

  // Activity counts only the last 52 weeks.
  await act(async () => openTab("activity"));
  expect(screen.getByTestId("stats-activity")).toHaveTextContent(
    /Games in the last year\s*3\s*Days played\s*1/,
  );
  expect(screen.getByTestId("activity-heatmap")).toBeTruthy();
});

test("tabs with data come first, and Multiplayer leads for a mostly multiplayer player", async () => {
  const s = fixtureStats();
  await signedInStats({
    ...emptyStats,
    activity: [{ games: 4, localDate: today }],
    multiplayer: s.multiplayer,
    trends: s.trends.filter((r) => r.mode !== "full"),
  });
  const order = screen
    .getAllByRole("tab")
    .map((t) => (t.props as { testID: string }).testID.replace("stats-tab-", ""));
  expect(order).toEqual(["multiplayer", "trends", "activity", "weakness"]);
  expect(screen.getByTestId("stats-multiplayer")).toBeTruthy();
});

test("a type with chances but no takes shows its take rate without a per-take placeholder", async () => {
  const types = emptyTypeStats();
  Object.assign(types[1], { opportunities: 7 });
  Object.assign(types[2], { opportunities: 1, takes: 1, totalMs: 2_000 });
  await signedInStats({ ...emptyStats, weakness: weaknessProfile(types) });
  await act(async () => openTab("weakness"));
  expect(screen.getByTestId("weakness-1")).toHaveTextContent(/Found 0% of 7 chances$/);
  expect(screen.getByTestId("weakness-2")).toHaveTextContent(/of 1 chance, 2\.0 s to spot$/);
});

test("home shows the streak and the weakest-type practice card", async () => {
  reply = fixtureStats();
  await act(async () => mockAuthState.setUser("me"));
  await render(<Home />);
  await flush();
  expect(screen.queryByTestId("home-streak")).toBeNull();
  expect(screen.getByTestId("practice-1")).toBeTruthy();
  expect(screen.getByText("Practice your weakest type")).toBeTruthy();

  await act(async () => saveMultiplayerGame({ rank: 1, sets: 3 }));
  await flush();
  expect(screen.getByTestId("home-streak")).toHaveTextContent("1 day streak");
});

describe("reset stats", () => {
  const confirmReset = async () => {
    const alert = jest.spyOn(Alert, "alert");
    await render(<SettingsScreen />);
    await act(async () => fireEvent.press(screen.getByTestId("reset-stats")));
    const [title, message, buttons] = alert.mock.calls.at(-1)!;
    expect(title).toBe("Reset stats?");
    await act(async () => buttons!.find((b) => b.style === "destructive")!.onPress!());
    await flush();
    return message!;
  };

  test("signed out, it deletes this device's games and calls no server", async () => {
    const calls: string[] = [];
    const prev = global.fetch;
    global.fetch = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      return prev(url);
    }) as typeof fetch;
    saveMultiplayerGame({ rank: 1, sets: 3 });
    expect(playedDates()).not.toHaveLength(0);
    expect(await confirmReset()).toMatch(/Every game saved on this phone is deleted/);
    expect(playedDates()).toEqual([]);
    expect(calls.filter((c) => c.includes("/stats"))).toEqual([]);
    expect(screen.getByTestId("stats-status")).toHaveTextContent("Stats reset");
  });

  test("signed in, it resets the server's stats, then this device's games", async () => {
    const calls: string[] = [];
    let fail = false;
    global.fetch = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url.replace(/^.*\/\/[^/]+/, "")}`);
      if (url.endsWith("/me")) return Response.json({ username: "me", usernameChangedAt: null });
      if (url.endsWith("/stats") && init?.method === "DELETE")
        return fail ? new Response("", { status: 500 }) : Response.json({ reset: true });
      return Response.json({ error: "not_found" }, { status: 404 });
    }) as typeof fetch;
    await act(async () => mockAuthState.setUser("me"));
    await flush();
    saveMultiplayerGame({ rank: 1, sets: 3 });

    fail = true;
    expect(await confirmReset()).toMatch(/start over on every device/);
    expect(playedDates()).not.toHaveLength(0);
    expect(screen.getByTestId("stats-status")).toHaveTextContent(/Couldn't reset/);

    fail = false;
    await confirmReset();
    expect(calls).toContain("DELETE /stats");
    expect(playedDates()).toEqual([]);
    expect(screen.getByTestId("stats-status")).toHaveTextContent("Stats reset");
  });
});
