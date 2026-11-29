import * as fb from "@react-native-firebase/auth";
import { emptyTypeStats, weaknessProfile } from "@set/core";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, Text as MockText } from "react-native";
import { resetStats, startAccount } from "../account";
import Home from "../app/index";
import SettingsScreen from "../app/settings";
import StatsScreen from "../app/stats";
import { API_URL } from "../config";
import {
  getResult,
  hasPlayed,
  localDate,
  type LocalResult,
  personalBest,
  playedDates,
  queuedResultIds,
  saveMultiplayerGame,
  saveResult,
} from "../db";
import type { Stats } from "../stats";
import { syncResults } from "../sync";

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

test("one day with several games shows one series and describes both best and average", async () => {
  await signedInStats({ ...emptyStats, trends: fixtureStats().trends.slice(0, 1) });
  const chart = screen.getByTestId("trend-full-time");
  const plot = chart.queryAll((n) => !!n.props.onLayout)[0];
  await act(async () => fireEvent(plot, "layout", { nativeEvent: { layout: { width: 300 } } }));
  expect(chart.queryAll((n) => n.type === "RNSVGPath")).toHaveLength(1);
  expect(chart.queryAll((n) => n.type === "RNSVGCircle")).toHaveLength(1);
  expect(screen.queryByText("Day's average")).toBeNull();
  expect(screen.getByTestId("trend-full-time")).toHaveTextContent(
    /best 4:00\.0, average 5:00\.0 \(2 games\)/,
  );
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

  saveMultiplayerGame({ rank: 1, sets: 3 });
  expect(await screen.findByTestId("home-streak")).toHaveTextContent("1 day streak");
});

test("a tab with nothing to show says so on its own once another tab has data", async () => {
  await signedInStats({ ...fixtureStats(), activity: [], multiplayer: emptyStats.multiplayer });
  await act(async () => openTab("multiplayer"));
  expect(screen.getByText("Play a game with friends to start your record")).toBeTruthy();
  await act(async () => openTab("activity"));
  expect(screen.getByText("No games in the last year")).toBeTruthy();
});

test("activity older than the grid leaves its tab at the back", async () => {
  await signedInStats({ ...emptyStats, activity: [{ games: 1, localDate: "2000-01-01" }] });
  expect(screen.getByTestId("stats-empty")).toHaveTextContent(EMPTY);
});

test("weak kinds come first, and rows read as one to VoiceOver", async () => {
  const s = fixtureStats();
  // Flagged on its drills, at a higher find rate than the rest.
  const weakness = {
    ...s.weakness,
    rows: s.weakness.rows.map((r) => (r.mask === 9 ? { ...r, flagged: true, rate: 0.99 } : r)),
  };
  await signedInStats({ ...s, weakness });
  await act(async () => openTab("weakness"));
  const ids = screen
    .getAllByTestId(/^weakness-\d+$/)
    .map((r) => (r.props as { testID: string }).testID);
  expect(ids.slice(0, 2)).toEqual(["weakness-1", "weakness-9"]);
  expect(screen.getByLabelText(/^Only fill differs, weak\. Found 25%/)).toBeTruthy();
  await act(async () => openTab("multiplayer"));
  expect(screen.getByLabelText("Rating: 12")).toBeTruthy();
});

describe("reset stats", () => {
  const result = (
    id: string,
    uid: string | null,
    over: Partial<LocalResult> = {},
  ): LocalResult => ({
    challengeId: null,
    durationMs: 1000,
    events: [],
    id,
    localDate: today,
    meanMs: null,
    misses: 0,
    mode: "full",
    score: 1000,
    seed: "full:ABCDEFGHJKMN",
    startedAt: 1,
    uid,
    ...over,
  });

  /** A server whose uploads and reset can fail; records "METHOD /path" and who asked. */
  let calls: string[];
  let upload: () => Response | Promise<Response>;
  let reset: () => Response | Promise<Response>;
  let ackAll: boolean;
  beforeEach(() => {
    calls = [];
    ackAll = true;
    upload = () => new Response("", { status: 503 });
    reset = () => Response.json({ reset: true });
    global.fetch = (async (url: string, init: RequestInit = {}) => {
      const token = (init.headers as Record<string, string>).Authorization?.slice("Bearer ".length);
      calls.push(`${init.method ?? "GET"} ${url.slice(API_URL.length)} ${token}`);
      if (url.endsWith("/me")) return Response.json({ username: "me", usernameChangedAt: null });
      if (url.endsWith("/results")) {
        if (!ackAll) return upload();
        const { results } = JSON.parse(init.body as string) as { results: { id: string }[] };
        return Response.json({ acked: results.map((r) => r.id) });
      }
      if (url.endsWith("/stats") && init.method === "DELETE") return reset();
      return Response.json({ error: "not_found" }, { status: 404 });
    }) as unknown as typeof fetch;
  });
  const signIn = async (uid: string | null) => {
    await act(async () => mockAuthState.setUser(uid));
    await flush();
  };
  // Each test starts and ends with nothing stored.
  afterEach(async () => {
    ackAll = true;
    for (const uid of ["me", "other"]) {
      await signIn(uid);
      await act(async () => syncResults());
    }
    await signIn(null);
    await act(async () => resetStats(null));
    expect(playedDates()).toEqual([]);
  });

  const openDialog = async () => {
    const alert = jest.spyOn(Alert, "alert");
    alert.mockClear();
    await render(<SettingsScreen />);
    await act(async () => fireEvent.press(screen.getByTestId("reset-stats")));
    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toBe("Reset stats?");
    const press = async (style: string) => {
      await act(async () => buttons!.find((b) => b.style === style)!.onPress?.());
      await flush();
    };
    return { message: message!, press };
  };
  const confirmReset = async () => {
    const { message, press } = await openDialog();
    await press("destructive");
    return message;
  };
  const status = () => screen.getByTestId("stats-status");

  test("signed out, it deletes this device's games and calls no server", async () => {
    saveMultiplayerGame({ rank: 1, sets: 3 });
    saveResult(result("g", null));
    expect(playedDates()).not.toHaveLength(0);
    const message = await confirmReset();
    expect(message).toMatch(/Every game saved on this phone is deleted/);
    expect(message).not.toMatch(/waiting to upload/);
    expect(playedDates()).toEqual([]);
    expect(getResult("g")).toBeNull();
    expect(calls).toEqual([]);
    expect(status()).toHaveTextContent("Stats reset");
  });

  test("signed in, it uploads queued games, resets the server's stats, then this device's games", async () => {
    await signIn("me");
    saveMultiplayerGame({ rank: 1, sets: 3 });
    saveResult(result("q", "me"));
    reset = () => {
      // Still here while the server resets.
      expect(getResult("q")).not.toBeNull();
      return Response.json({ reset: true });
    };
    expect(await confirmReset()).toMatch(/start over on every device/);
    const order = calls.filter((c) => /\/(results|stats)/.test(c));
    expect(order.slice(0, 2)).toEqual(["POST /results token-me", "DELETE /stats token-me"]);
    expect(playedDates()).toEqual([]);
    expect(queuedResultIds()).toEqual([]);
    expect(status()).toHaveTextContent("Stats reset");
  });

  test("cancel does nothing", async () => {
    saveResult(result("g", null));
    const { press } = await openDialog();
    await press("cancel");
    expect(getResult("g")).not.toBeNull();
    expect(screen.queryByTestId("stats-status")).toBeNull();
  });

  test.each([
    ["fails", () => new Response("", { status: 503 })],
    ["acknowledges nothing", () => Response.json({ acked: [] })],
  ])(
    "when an upload %s, the game leaves this device's stats and uploads later",
    async (_, reply) => {
      await signIn("me");
      ackAll = false;
      upload = reply;
      saveResult(result("q", "me", { mode: "daily", seed: "daily:2026-11-25" }));
      expect(await confirmReset()).toMatch(/waiting to upload are deleted from this phone once/);
      expect(status()).toHaveTextContent("Stats reset");
      expect(playedDates()).toEqual([]);
      expect(personalBest("daily", "")).toBeNull();
      expect(queuedResultIds()).toEqual(["q"]);

      ackAll = true;
      await act(async () => syncResults());
      expect(queuedResultIds()).toEqual([]);
      expect(getResult("q")).toBeNull();
      expect(hasPlayed("daily:2026-11-25", null)).toBe(true);
    },
  );

  test("a failed server reset keeps this device's games and says what to do", async () => {
    await signIn("me");
    saveMultiplayerGame({ rank: 1, sets: 3 });
    reset = () => Response.json({ error: "not_found" }, { status: 404 });
    await confirmReset();
    expect(playedDates()).not.toHaveLength(0);
    expect(status()).toHaveTextContent("Couldn't reset your stats. Try again later.");
  });

  test("a lost reply keeps this device's games and refetches stats", async () => {
    await signIn("me");
    saveMultiplayerGame({ rank: 1, sets: 3 });
    // saveMultiplayerGame bumps the games version (a stats refetch) 100 ms later, this test's and
    // the previous test's alike. Wait them out so none lands in the counted window; same-delay
    // timers fire in the order they were set.
    await act(() => new Promise((r) => setTimeout(r, 100)));
    await render(<StatsScreen />);
    await flush();
    const fetches = () => calls.filter((c) => c.startsWith("GET /stats")).length;
    reset = () => Promise.reject(new TypeError("Network request failed"));
    const before = fetches();
    await act(async () => {
      await expect(resetStats("me")).rejects.toThrow("Network");
    });
    await flush();
    expect(fetches()).toBe(before + 1);
    await confirmReset();
    expect(playedDates()).not.toHaveLength(0);
    expect(status()).toHaveTextContent(/Couldn't confirm the reset/);
  });

  test("another account's queued games still upload for it", async () => {
    ackAll = false;
    await signIn("other");
    saveResult(result("theirs", "other"));
    await signIn("me");
    saveResult(result("guest", null));
    ackAll = true;
    await confirmReset();
    expect(getResult("guest")).toBeNull();
    expect(playedDates()).toEqual([]);
    expect(queuedResultIds()).toEqual(["theirs"]);
    await signIn(null);
    await confirmReset();
    expect(queuedResultIds()).toEqual(["theirs"]);

    calls = [];
    await signIn("other");
    expect(calls).toContain("POST /results token-other");
    expect(queuedResultIds()).toEqual([]);
    expect(getResult("theirs")).toBeNull();
  });

  test("it never resets an account other than the one confirmed", async () => {
    await signIn("me");
    saveMultiplayerGame({ rank: 1, sets: 3 });
    const { press } = await openDialog();
    await signIn("other");
    await press("destructive");
    expect(status()).toHaveTextContent(/account changed, so nothing was reset/);

    // Switched while the confirmed account's games are uploading.
    await signIn("me");
    saveResult(result("q", "me"));
    ackAll = false;
    upload = () => {
      mockAuthState.setUser("other");
      return Response.json({ acked: ["q"] });
    };
    await confirmReset();
    expect(calls.some((c) => c.startsWith("DELETE"))).toBe(false);
    expect(playedDates()).not.toHaveLength(0);
  });

  test("the row waits for a reset in progress", async () => {
    await signIn("me");
    let done!: (r: Response) => void;
    reset = () => new Promise<Response>((r) => (done = r));
    await confirmReset();
    expect(screen.getByTestId("reset-stats")).toBeDisabled();
    // Nor can a reopened Settings start a second one over it.
    await expect(resetStats("me")).rejects.toThrow("already running");
    await act(async () => done(Response.json({ reset: true })));
    await flush();
    expect(screen.getByTestId("reset-stats")).toBeEnabled();
  });

  test("a game finishing while the server resets is kept", async () => {
    await signIn("me");
    saveResult(result("old", "me"));
    reset = () => {
      saveMultiplayerGame({ rank: 1, sets: 3 });
      saveResult(result("new", null, { localDate: "2026-01-01" }));
      return Response.json({ reset: true });
    };
    await confirmReset();
    expect(getResult("old")).toBeNull();
    expect(getResult("new")).not.toBeNull();
    expect(playedDates()).toEqual(["2026-01-01", today]);
  });

  test("a second reset keeps a new game after upload cleanup reuses the old rowid", async () => {
    await signIn("me");
    ackAll = false;
    upload = () => Response.json({ acked: [] });
    saveResult(result("reset-old", "me"));
    await act(async () => resetStats("me"));
    expect(playedDates()).toEqual([]);
    expect(queuedResultIds()).toEqual(["reset-old"]);

    ackAll = true;
    reset = () => {
      expect(getResult("reset-old")).toBeNull();
      saveResult(result("reset-new", null));
      return Response.json({ reset: true });
    };
    await act(async () => resetStats("me"));
    expect(getResult("reset-new")).not.toBeNull();
    expect(playedDates()).toEqual([today]);
  });

  test("a played daily stays done", async () => {
    saveResult(result("d", null, { mode: "daily", seed: "daily:2026-11-23" }));
    await confirmReset();
    expect(getResult("d")).toBeNull();
    expect(hasPlayed("daily:2026-11-23", null)).toBe(true);
    expect(hasPlayed("daily:2026-11-24", null)).toBe(false);
    expect(playedDates()).toEqual([]);
  });
});
