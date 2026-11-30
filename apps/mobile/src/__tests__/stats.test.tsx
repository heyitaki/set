import * as fb from "@react-native-firebase/auth";
import {
  cardId,
  emptyTypeStats,
  isSet,
  setMask,
  weaknessProfile,
  type WeaknessProfile,
} from "@set/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { router } from "expo-router";
import { Alert, AppState, Dimensions, Text as MockText } from "react-native";
import { resetStats, startAccount } from "../account";
import Home from "../app/index";
import SettingsScreen from "../app/settings";
import StatsScreen from "../app/stats";
import { Card } from "../components/Card";
import { API_URL } from "../config";
import { formatDate } from "../dates";
import {
  changed,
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
import { getSettings, updateSettings } from "../settings";
import { type Stats, type StatsWindow, type TrendRow, windowStart } from "../stats";
import { syncResults } from "../sync";
import { themeById } from "../themes";
import { DRILL_INK, LIGHT } from "../ui";
import { accentsFor } from "../ui/accents";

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

const EMPTY = "Play some games to track your stats!";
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
/** The weakness profile for each start date a request asks for; null plays an older server. */
let weaknessSince: ((from: string) => WeaknessProfile) | null;
let asked: string[];
let stopAccount: () => void;
beforeEach(() => {
  asked = [];
  weaknessSince = null;
  updateSettings({ statsWindow: "30d", theme: "classic" });
  global.fetch = (async (url: string) => {
    if (url.endsWith("/me")) return Response.json({ username: "me", usernameChangedAt: null });
    asked.push(url.slice(API_URL.length));
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith("/stats"))
      return Response.json({
        ...reply,
        ...(weaknessSince && {
          weaknessSince: Object.fromEntries(
            searchParams.getAll("since").map((d) => [d, weaknessSince!(d)]),
          ),
        }),
      });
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
/** The Weakness tab keeps each kind's figures behind this button. */
const showNumbers = () => act(async () => fireEvent.press(screen.getByTestId("weakness-numbers")));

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

test("a new player sees one message and no tabs, picker or charts", async () => {
  weaknessSince = () => weaknessProfile(emptyTypeStats());
  await signedInStats(emptyStats);
  expect(screen.getByText(EMPTY)).toBeTruthy();
  expect(screen.queryAllByRole("tab")).toEqual([]);
  expect(screen.queryAllByRole("radio")).toEqual([]);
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
  await showNumbers();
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
  await showNumbers();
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

test("activity older than the grid alone counts as no stats", async () => {
  await signedInStats({ ...emptyStats, activity: [{ games: 1, localDate: "2000-01-01" }] });
  expect(screen.getByTestId("stats-empty")).toHaveTextContent(EMPTY);
});

test("activity older than the grid leaves its tab at the back", async () => {
  // Multiplayer is empty too: Activity would come before it if its old day counted.
  await signedInStats({
    ...fixtureStats(),
    activity: [{ games: 1, localDate: "2000-01-01" }],
    multiplayer: emptyStats.multiplayer,
  });
  expect(screen.getAllByRole("tab").at(-1)!.props.testID).toBe("stats-tab-activity");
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

test("weakness bars follow each kind's rate and the overall rate", async () => {
  const s = fixtureStats();
  await signedInStats(s);
  await act(async () => openTab("weakness"));
  const weak = accentsFor(getSettings().theme, false).text[DRILL_INK];
  expect(screen.getByTestId("weakness-bar-1")).toHaveStyle({ backgroundColor: weak, width: "25%" });
  expect(screen.getByTestId("weakness-bar-2")).toHaveStyle({
    backgroundColor: LIGHT.secondaryLabel,
    width: "75%",
  });
  expect(screen.getByTestId("weakness-bar-1").parent).toHaveStyle({ backgroundColor: LIGHT.fill });
  // A weak kind's percentage and its "Weak" take the bar's ink; every other percentage is Label.
  const row = (mask: number) => within(screen.getByTestId(`weakness-${mask}`));
  expect(row(1).getByText("25%")).toHaveStyle({ color: weak });
  expect(row(1).getByText("Weak")).toHaveStyle({ color: weak });
  expect(row(2).getByText("75%")).toHaveStyle({ color: LIGHT.label });
  const ticks = screen.getAllByTestId(/^weakness-tick-\d+$/);
  expect(ticks).toHaveLength(15);
  for (const tick of ticks)
    expect(tick).toHaveStyle({
      backgroundColor: LIGHT.label,
      left: `${100 * s.weakness.overallRate!}%`,
    });
  expect(screen.getByText("Your overall rate, 72%")).toBeTruthy();
  // The summary leads, then the chart, with the explanation under it.
  expect(screen.getByTestId("stats-weakness")).toHaveTextContent(
    /Sets you found\s*72%\s*Each kind of set[\s\S]*Your overall rate, 72%[\s\S]*Only fill differs[\s\S]*How often you took/,
  );
});

test("weakness notes weak kinds and kinds with too few chances", async () => {
  // No takes at all, so the one kind with enough chances to be judged is weak.
  const types = emptyTypeStats();
  [1, 29, 30].forEach((opportunities, i) => Object.assign(types[i + 1], { opportunities }));
  await signedInStats({ ...emptyStats, weakness: weaknessProfile(types) });
  await act(async () => openTab("weakness"));
  expect(screen.getByTestId("weakness-1")).toHaveTextContent(/Only 1 chance$/);
  expect(screen.getByTestId("weakness-2")).toHaveTextContent(/Only 29 chances$/);
  expect(screen.getByTestId("weakness-3")).toHaveTextContent(/Weak/);
  expect(screen.getByTestId("weakness-3")).not.toHaveTextContent(/chance/);
  expect(screen.getByTestId("weakness-1")).not.toHaveTextContent(/Weak/);
  expect(screen.getByTestId("weakness-2")).not.toHaveTextContent(/Weak/);
});

test("each kind's example cards form a set of that kind", async () => {
  await signedInStats(fixtureStats());
  await act(async () => openTab("weakness"));
  const idsOf = (mask: number) =>
    screen
      .getAllByTestId(new RegExp(`^weakness-card-${mask}-\\d+$`))
      .map((c) => Number(c.props.testID.split("-")[3]));
  for (let mask = 1; mask < 16; mask++) {
    const ids = idsOf(mask);
    expect(ids).toHaveLength(3);
    expect(isSet(ids[0], ids[1], ids[2])).toBe(true);
    expect(setMask(ids[0], ids[1])).toBe(mask);
  }
  // A feature that stays the same is one symbol, the second shape, the first ink, solid.
  expect(idsOf(1)).toEqual([0, 1, 2].map((fill) => cardId([0, 1, 0, fill])));
  expect(idsOf(14)).toEqual([0, 1, 2].map((i) => cardId([i, i, i, 0])));
});

test("example cards and weak kinds follow the player's card theme", async () => {
  updateSettings({ theme: "bold" });
  await signedInStats(fixtureStats());
  await act(async () => openTab("weakness"));
  const [card] = screen.getAllByTestId(/^weakness-card-1-\d+$/);
  expect(card).toHaveStyle({ boxShadow: themeById("bold").cardShadow, width: 24 });
  expect(screen.getByTestId("weakness-bar-1")).toHaveStyle({
    backgroundColor: accentsFor("bold", false).text[DRILL_INK],
  });
});

test("Show numbers shows each kind's figures and hides them again", async () => {
  const s = fixtureStats();
  // Kind 2 has too few chances to be judged.
  const weakness = {
    ...s.weakness,
    rows: s.weakness.rows.map((r) => (r.mask === 2 ? { ...r, opportunities: 5, rate: 0.2 } : r)),
  };
  await signedInStats({ ...s, weakness });
  await act(async () => openTab("weakness"));
  const button = () => screen.getByTestId("weakness-numbers");
  const label = /^Only fill differs, weak\. Found 25% of 40 chances/;

  expect(button()).toHaveTextContent("Show numbers");
  expect(button()).toHaveProp("accessibilityRole", "button");
  expect(button()).toHaveProp("accessibilityLabel", "Show numbers");
  expect(screen.getByTestId("practice-1-findall")).toHaveProp("accessibilityRole", "button");
  expect(screen.queryByText(/Found 25% of 40 chances/)).toBeNull();
  expect(screen.getByTestId("weakness-2")).toHaveTextContent(/Only 5 chances$/);
  // VoiceOver reads the figures whether or not they show.
  expect(screen.getByLabelText(label)).toBeTruthy();

  await showNumbers();
  expect(button()).toHaveTextContent("Hide numbers");
  expect(button()).toHaveProp("accessibilityLabel", "Hide numbers");
  expect(screen.getByText(/Found 25% of 40 chances/)).toBeTruthy();
  expect(screen.getByTestId("weakness-2")).toHaveTextContent(
    /Found 20% of 5 chances, 2\.0 s to spot$/,
  );
  expect(screen.queryByText(/Only 5 chances/)).toBeNull();
  expect(screen.getByLabelText(label)).toBeTruthy();

  await showNumbers();
  expect(button()).toHaveTextContent("Show numbers");
  expect(screen.queryByText(/Found 25% of 40 chances/)).toBeNull();
  expect(screen.getByTestId("weakness-2")).toHaveTextContent(/Only 5 chances$/);
});

test("a kind with only drill answers shows its drills line and no bar", async () => {
  const s = fixtureStats();
  const weakness = {
    ...s.weakness,
    rows: s.weakness.rows.map((r) =>
      r.mask === 6 ? { ...r, meanMs: null, opportunities: 0, rate: null, takes: 0 } : r,
    ),
  };
  await signedInStats({ ...s, weakness });
  await act(async () => openTab("weakness"));
  const drills = /Drills: 70% right, 1\.5 s per answer$/;
  expect(screen.getByTestId("weakness-6")).toHaveTextContent(drills);
  expect(screen.queryByTestId("weakness-bar-6")).toBeNull();
  expect(screen.queryByTestId("weakness-tick-6")).toBeNull();
  expect(screen.getByTestId("weakness-bar-1")).toBeTruthy();
  // With no rate to rank it by, it comes after every kind that has one.
  expect(screen.getAllByTestId(/^weakness-\d+$/).at(-1)).toHaveProp("testID", "weakness-6");
  await showNumbers();
  expect(screen.getByTestId("weakness-6")).toHaveTextContent(drills);
});

test("drill answers alone draw no legend, bars or button", async () => {
  const types = emptyTypeStats();
  Object.assign(types[6], { drillAttempts: 10, drillCorrect: 7, drillMs: 15_000 });
  await signedInStats({ ...emptyStats, weakness: weaknessProfile(types) });
  await act(async () => openTab("weakness"));
  expect(screen.getByTestId("weakness-6")).toHaveTextContent(/Drills: 70% right/);
  expect(screen.getAllByTestId(/^weakness-\d+$/)).toHaveLength(1);
  expect(screen.queryByText(/Your overall rate/)).toBeNull();
  expect(screen.queryByTestId("weakness-numbers")).toBeNull();
  expect(screen.queryAllByTestId(/^weakness-(bar|tick)-/)).toEqual([]);
});

test("weakness stacks each kind at accessibility text sizes", async () => {
  // Jest's own window has a text scale of 2, so both sides of the breakpoint are set here.
  const window = Dimensions.get("window");
  const spy = jest.spyOn(Dimensions, "get");
  const open = async (fontScale: number) => {
    spy.mockReturnValue({ ...window, fontScale });
    await signedInStats(fixtureStats());
    await act(async () => openTab("weakness"));
  };
  try {
    const legend = () => screen.getByText("Your overall rate, 72%").parent;
    const rule = (under: string) => screen.getByTestId(`weakness-rule-${under}`);
    const nameLine = () =>
      within(screen.getByTestId("weakness-1")).getByText("Only fill differs").parent!;
    // The largest ordinary size: text beside the example cards. The legend, the hairlines and a
    // link's title start with the names at 112, so the link itself starts its tile (30pt times the
    // text scale) and 12pt gap earlier.
    await open(1.353);
    expect(screen.getByTestId("weakness-1")).toHaveStyle({ flexDirection: "row" });
    expect(screen.getByTestId("practice-1-findall")).toHaveStyle({
      paddingStart: 112 - (30 * 1.353 + 12),
    });
    expect(legend()).toHaveStyle({ paddingStart: 112 });
    expect(rule("1")).toHaveStyle({ marginStart: 112 });
    expect(rule("practice-1-findall")).toHaveStyle({ marginStart: 112 });
    expect(nameLine()).not.toHaveStyle({ flexWrap: "wrap" });
    // The text column shrinks as well as grows, so a long name wraps and never widens the row.
    expect(nameLine().parent).toHaveStyle({ flexBasis: 0, flexGrow: 1, flexShrink: 1 });
    await screen.unmount();
    // The first accessibility size: text under the cards, everything at the cell's inset, and a
    // hairline under a link at its title, past the tile (capped at 1.6 times its 30pt) and gap.
    await open(1.786);
    expect(screen.getByTestId("weakness-1")).toHaveStyle({ flexDirection: "column" });
    expect(screen.getByTestId("practice-1-findall")).toHaveStyle({ paddingStart: 16 });
    // Top-aligned, so its tick stays beside the first line when the text wraps.
    expect(legend()).toHaveStyle({ alignItems: "flex-start", paddingStart: 16 });
    expect(rule("1")).toHaveStyle({ marginStart: 16 });
    expect(rule("practice-1-findall")).toHaveStyle({ marginStart: 16 + (30 * 1.6 + 12) });
    // "Weak" drops under a name it does not fit beside.
    expect(nameLine()).toHaveStyle({ flexWrap: "wrap" });
    expect(nameLine().parent).not.toHaveStyle({ flexGrow: 1 });
  } finally {
    spy.mockRestore();
  }
});

test("only the kinds picked for practice carry links, each under its own bar", async () => {
  const types = emptyTypeStats();
  for (let m = 1; m < 16; m++) Object.assign(types[m], { opportunities: 40, takes: 30 });
  // Three weak kinds: practice takes the two with the lowest rates.
  [10, 12, 14].forEach((takes, i) => Object.assign(types[i + 1], { takes }));
  const weakness = weaknessProfile(types);
  expect(weakness.rows.filter((r) => r.flagged).map((r) => r.mask)).toEqual([1, 2, 3]);
  expect(weakness.practice).toEqual([1, 2]);
  await signedInStats({ ...fixtureStats(), weakness });
  await act(async () => openTab("weakness"));
  const ids: string[] = screen
    .getAllByTestId(/^(weakness-\d+|practice-\d+-\w+)$/)
    .map((r) => r.props.testID);
  expect(ids.slice(0, 7)).toEqual([
    "weakness-1",
    "practice-1-findall",
    "practice-1-third",
    "weakness-2",
    "practice-2-findall",
    "practice-2-third",
    "weakness-3",
  ]);
  // The third weak kind says so, with no links, and no other kind has any.
  expect(screen.getByTestId("weakness-3")).toHaveTextContent(/Weak/);
  expect(ids.filter((id) => id.startsWith("practice-"))).toHaveLength(4);
});

test("a weak kind's practice links start a targeted drill", async () => {
  await signedInStats(fixtureStats());
  await act(async () => openTab("weakness"));
  await act(async () => fireEvent.press(screen.getByTestId("practice-1-findall")));
  expect(router.push).toHaveBeenLastCalledWith("/start/findall?mask=1");
  await act(async () => fireEvent.press(screen.getByTestId("practice-1-third")));
  expect(router.push).toHaveBeenLastCalledWith("/start/third?mask=1");
  // The links sit under the weak kind's bar, not in a card of their own.
  expect(screen.queryByText("Practice a weak spot")).toBeNull();
  expect(screen.queryByTestId("practice-1")).toBeNull();
});

test("each example card draws the attributes named by its testID", async () => {
  await signedInStats(fixtureStats());
  await act(async () => openTab("weakness"));
  const theme = themeById(getSettings().theme);
  const cards = Array.from({ length: 15 }, (_, i) => {
    const examples = screen.getAllByTestId(new RegExp(`^weakness-card-${i + 1}-\\d+$`));
    expect(examples).toHaveLength(3);
    return examples;
  }).flat();
  await render(
    <>
      {cards.map((card) => (
        <Card
          key={card.props.testID}
          id={Number(card.props.testID.split("-")[3])}
          testID={card.props.testID}
          theme={theme}
          width={24}
        />
      ))}
    </>,
  );
  for (const card of cards)
    expect(card).toHaveProp(
      "accessibilityLabel",
      screen.getByTestId(card.props.testID).props.accessibilityLabel,
    );
});

test("weakness hairlines stop before the final kind or practice link", async () => {
  await signedInStats(fixtureStats());
  await act(async () => openTab("weakness"));
  const rules = () => screen.getAllByTestId(/^weakness-rule-/).map((rule) => rule.props.testID);
  expect(rules()).toEqual([
    "weakness-rule-1",
    "weakness-rule-practice-1-findall",
    "weakness-rule-practice-1-third",
    ...Array.from({ length: 13 }, (_, i) => `weakness-rule-${i + 2}`),
  ]);

  await screen.unmount();
  const types = emptyTypeStats();
  Object.assign(types[1], { opportunities: 40 });
  const weakness = weaknessProfile(types);
  expect(weakness.practice).toEqual([1]);
  await signedInStats({ ...emptyStats, weakness });
  await act(async () => openTab("weakness"));
  expect(screen.getByTestId("practice-1-third")).toBeTruthy();
  expect(rules()).toEqual(["weakness-rule-1", "weakness-rule-practice-1-findall"]);
});

test("weakness bars reach both rate endpoints while ticks overhang their tracks", async () => {
  const types = emptyTypeStats();
  Object.assign(types[1], { opportunities: 1 });
  Object.assign(types[2], { opportunities: 1, takes: 1 });
  await signedInStats({ ...emptyStats, weakness: weaknessProfile(types) });
  await act(async () => openTab("weakness"));
  for (const [mask, width] of [
    [1, "0%"],
    [2, "100%"],
  ] as const) {
    const bar = screen.getByTestId(`weakness-bar-${mask}`);
    const tick = screen.getByTestId(`weakness-tick-${mask}`);
    expect(bar).toHaveStyle({ width, height: "100%" });
    expect(bar.parent).toHaveStyle({ height: 10, borderRadius: 3, overflow: "hidden" });
    expect(tick).toHaveStyle({
      position: "absolute",
      top: -4,
      width: 2,
      height: 18,
      marginLeft: -1,
    });
    expect(tick.parent).toBe(bar.parent!.parent);
    expect(tick.parent).not.toHaveStyle({ overflow: "hidden" });
  }
});

test("weakness chart keeps its spacing, typography and inks at text scale two", async () => {
  const types = emptyTypeStats();
  Object.assign(types[1], { opportunities: 5, takes: 1 });
  Object.assign(types[2], { opportunities: 5, takes: 1 });
  await signedInStats({ ...emptyStats, weakness: weaknessProfile(types) });
  await act(async () => openTab("weakness"));
  const row = within(screen.getByTestId("weakness-1"));
  expect(row.getByText("20%")).toHaveStyle({ width: 92, textAlign: "right" });
  expect(screen.getByTestId("weakness-rule-1")).toHaveStyle({ backgroundColor: LIGHT.separator });
  expect(row.getAllByTestId(/^weakness-card-1-/)[0].parent).toHaveStyle({
    alignSelf: "flex-start",
    backgroundColor: LIGHT.groupedBackground,
    padding: 4,
    gap: 2,
    borderRadius: 6,
  });
  const legend = screen.getByText("Your overall rate, 20%");
  expect(legend.parent).toHaveStyle({ paddingTop: 12 });
  expect(legend.parent!.children[0]).toHaveStyle({ width: 2, height: 24, marginTop: 6 });
  expect(row.getByText("Only 5 chances")).toHaveStyle({
    fontSize: 13,
    color: LIGHT.secondaryLabel,
  });
  expect(row.getByText("Only fill differs")).toHaveStyle({ fontSize: 17, color: LIGHT.label });
  expect(within(screen.getByTestId("weakness-numbers")).getByText("Show numbers")).toHaveStyle({
    color: accentsFor(getSettings().theme, false).text[DRILL_INK],
  });
});

test("a window starts on a local calendar day, today included", () => {
  const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 23, 30);
  expect(windowStart("30d", at(2026, 11, 28))).toBe("2026-10-30");
  expect(windowStart("3m", at(2026, 11, 28))).toBe("2026-08-28");
  expect(windowStart("3m", at(2026, 1, 15))).toBe("2025-10-15");
  // No Feb 31: the month's last day.
  expect(windowStart("3m", at(2026, 5, 31))).toBe("2026-02-28");
  // Across the clock change on Nov 1.
  expect(windowStart("30d", at(2026, 11, 20))).toBe("2026-10-22");
});

describe("time windows", () => {
  const daysAgo = (n: number) => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12);
  };
  const day = (n: number) => localDate(daysAgo(n));
  const row = (mode: string, n: number, over: Partial<TrendRow>): TrendRow => ({
    avgDurationMs: null,
    avgMeanMs: null,
    avgScore: null,
    games: 1,
    localDate: day(n),
    maxScore: null,
    minDurationMs: null,
    minMeanMs: null,
    mode,
    wins: null,
    ...over,
  });
  const solo = (n: number, ms: number) => row("full", n, { avgDurationMs: ms, minDurationMs: ms });
  const room = (n: number, games: number, wins: number, sets: number) =>
    row("multiplayer", n, { avgScore: sets, games, maxScore: sets, wins });

  /** Games 400, 60 and 5 days ago, each older one better. */
  const windowed = (): Stats => ({
    activity: [60, 5].map((n) => ({ games: 2, localDate: day(n) })),
    datedSince: null,
    multiplayer: {
      games: 7,
      rating: 12,
      ratingHistory: [400, 60, 59, 5].map((n, i) => ({
        at: daysAgo(n).getTime(),
        rating: i,
        localDate: day(n),
      })),
      setsPerGame: 6,
      wins: 5,
    },
    trends: [
      solo(400, 100_000),
      room(400, 1, 1, 9),
      solo(60, 200_000),
      room(60, 3, 2, 4),
      solo(5, 300_000),
      room(5, 1, 0, 8),
    ],
    weakness: fixtureStats().weakness,
  });
  const quiet = (chances: number) => {
    const types = emptyTypeStats();
    Object.assign(types[1], { opportunities: chances, takes: 1, totalMs: 1000 });
    return weaknessProfile(types);
  };
  beforeEach(() => {
    weaknessSince = (from) => quiet(from === windowStart("30d", new Date()) ? 5 : 20);
  });

  const pick = (w: string) =>
    act(async () => fireEvent.press(screen.getByTestId(`stats-window-${w}`)));
  const selected = () =>
    screen
      .getAllByRole("radio")
      .filter((r) => r.props.accessibilityState?.checked)
      .map((r) => r.props.testID);
  const tabIds = () => screen.getAllByRole("tab").map((t) => t.props.testID);
  /** The 3-month start each dated stats request asked for. */
  const starts = () => asked.filter((p) => p.startsWith("/stats?")).map((p) => p.slice(-10));
  /** Runs with timers faked and the clock at 23:59:59 today. */
  const lateNight = async (run: (at: Date) => Promise<void>) => {
    const at = new Date();
    at.setHours(23, 59, 59, 0);
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick", "queueMicrotask"], now: at });
    try {
      await run(at);
    } finally {
      jest.useRealTimers();
    }
  };
  /** Makes the next stats reply wait, and returns what lets it through. */
  const holdNextStats = () => {
    const answer = global.fetch;
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    let holding = true;
    global.fetch = (async (url: string) => {
      const res = await answer(url);
      if (holding && new URL(url).pathname.endsWith("/stats")) {
        holding = false;
        await held;
      }
      return res;
    }) as unknown as typeof fetch;
    return () => release();
  };

  test("the opening Multiplayer tab carries its choice to an unvisited Trends tab", async () => {
    await signedInStats(windowed());
    expect(screen.getByTestId("stats-tab-multiplayer")).toHaveProp("accessibilityState", {
      selected: true,
    });
    expect(screen.getByTestId("stats-multiplayer")).toBeTruthy();
    await pick("all");
    await act(async () => openTab("trends"));
    expect(selected()).toEqual(["stats-window-all"]);
  });

  test("trends count, chart and name their best within the window", async () => {
    await signedInStats(windowed());
    await act(async () => openTab("trends"));
    expect(selected()).toEqual(["stats-window-30d"]);
    await pick("3m");
    const chart = () => screen.getByTestId("trend-full-time");
    expect(chart()).toHaveTextContent(/Best in 3 months: 3:20\.0/);
    expect(screen.getByText("Full deck · 2 games")).toBeTruthy();
    await pick("30d");
    expect(chart()).toHaveTextContent(/Best in 30 days: 5:00\.0/);
    expect(screen.getByText("Full deck · 1 game")).toBeTruthy();
    await pick("all");
    expect(chart()).toHaveTextContent(/Best ever: 1:40\.0/);
    expect(screen.getByText("Full deck · 3 games")).toBeTruthy();
  });

  test("multiplayer's record and rating chart follow the window; the rating stays current", async () => {
    await signedInStats(windowed());
    await act(async () => openTab("multiplayer"));
    await pick("3m");
    const tab = () => screen.getByTestId("stats-multiplayer");
    expect(tab()).toHaveTextContent(
      /Games played\s*4\s*Wins\s*2 \(50%\)\s*Sets per game\s*5\.0\s*Rating\s*12/,
    );
    expect(screen.getByTestId("rating-history")).toBeTruthy();
    await pick("30d");
    expect(tab()).toHaveTextContent(
      /Games played\s*1\s*Wins\s*0 \(0%\)\s*Sets per game\s*8\.0\s*Rating\s*12/,
    );
    // One point cannot draw a line.
    expect(screen.queryByTestId("rating-history")).toBeNull();
    await pick("all");
    expect(tab()).toHaveTextContent(/Games played\s*7\s*Wins\s*5 \(71%\)\s*Sets per game\s*6\.0/);
  });

  test("weakness uses the window's games and says when they are too few to mark weak kinds", async () => {
    await signedInStats(windowed());
    await act(async () => openTab("weakness"));
    await showNumbers();
    await pick("3m");
    expect(screen.getByText(/Found 5% of 20 chances/)).toBeTruthy();
    expect(screen.getByText(/needs 30 chances/)).toBeTruthy();
    await pick("30d");
    expect(screen.getByText(/Found 20% of 5 chances/)).toBeTruthy();
    await pick("all");
    expect(screen.getByText(/Found 25% of 40 chances/)).toBeTruthy();
    expect(screen.queryByText(/needs 30 chances/)).toBeNull();
  });

  test("weakness says from when games are dated, only while a window reaches further back", async () => {
    const at = daysAgo(40);
    await signedInStats({ ...windowed(), datedSince: at.getTime() });
    await act(async () => openTab("weakness"));
    await pick("3m");
    const note = `Some games from ${formatDate(at)} or earlier are only in All time.`;
    expect(screen.getByText(note)).toBeTruthy();
    await pick("30d");
    expect(screen.queryByText(note)).toBeNull();
    await pick("all");
    expect(screen.queryByText(note)).toBeNull();
  });

  test("weakness shows the coverage note on the window's first day", async () => {
    const at = daysAgo(29);
    await signedInStats({ ...windowed(), datedSince: at.getTime() });
    await act(async () => openTab("weakness"));
    expect(selected()).toEqual(["stats-window-30d"]);
    expect(
      screen.getByText(`Some games from ${formatDate(at)} or earlier are only in All time.`),
    ).toBeTruthy();
  });

  test("the numbers stay open across a window change and a refetch, and close when the tab is left", async () => {
    await signedInStats(windowed());
    await act(async () => openTab("weakness"));
    expect(selected()).toEqual(["stats-window-30d"]);
    await showNumbers();
    expect(screen.getByText(/Found 20% of 5 chances/)).toBeTruthy();
    await pick("3m");
    expect(screen.getByText(/Found 5% of 20 chances/)).toBeTruthy();
    // The next reply's figures differ, so finding them shows it landed with the numbers still open.
    weaknessSince = () => quiet(4);
    await act(async () => changed());
    await flush();
    expect(screen.getByText(/Found 25% of 4 chances/)).toBeTruthy();
    expect(screen.getByTestId("weakness-numbers")).toHaveTextContent("Hide numbers");
    await act(async () => openTab("trends"));
    await act(async () => openTab("weakness"));
    expect(selected()).toEqual(["stats-window-3m"]);
    expect(screen.queryByText(/Found 25% of 4 chances/)).toBeNull();
    expect(screen.getByTestId("weakness-numbers")).toHaveTextContent("Show numbers");
  });

  /** No games in the last 30 days, but some in the last 3 months. */
  const idle = (): Stats => {
    const s = windowed();
    return {
      ...s,
      activity: s.activity.filter((r) => r.localDate < day(40)),
      trends: s.trends.filter((r) => r.localDate < day(40)),
    };
  };

  test("each tab opens on the shortest window with data for it", async () => {
    const s = idle();
    weaknessSince = (from) =>
      from === windowStart("30d", new Date()) ? quiet(5) : weaknessProfile(emptyTypeStats());
    await signedInStats({
      ...s,
      trends: s.trends.filter((r) => r.mode === "full" || r.games === 1),
    });
    await act(async () => openTab("weakness"));
    expect(selected()).toEqual(["stats-window-30d"]);
    await act(async () => openTab("trends"));
    expect(selected()).toEqual(["stats-window-3m"]);
    await act(async () => openTab("multiplayer"));
    expect(selected()).toEqual(["stats-window-all"]);
    // Nothing was picked, so the windows the tabs widened to are not remembered.
    expect(getSettings().statsWindow).toBe("30d");
  });

  test("a picked window stays even when empty, and the others still widen from it", async () => {
    weaknessSince = () => weaknessProfile(emptyTypeStats());
    await signedInStats({ ...idle(), datedSince: Date.now() });
    const before = tabIds();
    await act(async () => openTab("trends"));
    await pick("30d");
    expect(screen.getByTestId("stats-empty")).toHaveTextContent(
      "No finished games in the last 30 days",
    );
    await act(async () => openTab("multiplayer"));
    expect(selected()).toEqual(["stats-window-3m"]);
    await pick("30d");
    expect(screen.getByTestId("stats-empty")).toHaveTextContent(
      "No games with friends in the last 30 days",
    );
    expect(tabIds()).toEqual(before);
    await act(async () => openTab("weakness"));
    expect(selected()).toEqual(["stats-window-all"]);
    await pick("3m");
    expect(screen.getByTestId("stats-empty")).toHaveTextContent(
      "No sets counted in the last 3 months",
    );
    expect(screen.getByText(/^Some games from .* only in All time\.$/)).toBeTruthy();
    await act(async () => openTab("trends"));
    expect(selected()).toEqual(["stats-window-30d"]);
  });

  test("the last choice is remembered, and widens only where it is empty", async () => {
    updateSettings({ statsWindow: "3m" });
    await signedInStats(windowed());
    await act(async () => openTab("trends"));
    expect(selected()).toEqual(["stats-window-3m"]);
    await pick("30d");
    expect(getSettings().statsWindow).toBe("30d");
    await screen.unmount();

    await signedInStats(idle());
    await act(async () => openTab("trends"));
    expect(selected()).toEqual(["stats-window-3m"]);
    expect(getSettings().statsWindow).toBe("30d");
  });

  test("the picker hides on Activity, on a tab with no games ever, and with an older server", async () => {
    await signedInStats(windowed());
    await act(async () => openTab("activity"));
    expect(screen.queryAllByRole("radio")).toEqual([]);
    await screen.unmount();

    await signedInStats({ ...windowed(), multiplayer: emptyStats.multiplayer, trends: [] });
    await act(async () => openTab("multiplayer"));
    expect(screen.queryAllByRole("radio")).toEqual([]);
    expect(screen.getByText("Play a game with friends to start your record")).toBeTruthy();
    await screen.unmount();

    weaknessSince = null;
    updateSettings({ statsWindow: "30d" });
    await signedInStats(windowed());
    await act(async () => openTab("trends"));
    expect(screen.queryAllByRole("radio")).toEqual([]);
    expect(screen.getByTestId("trend-full-time")).toHaveTextContent(/Best ever: 1:40\.0/);
  });

  test("home's practice card stays on all time", async () => {
    weaknessSince = () => weaknessProfile(emptyTypeStats());
    reply = windowed();
    await act(async () => mockAuthState.setUser("me"));
    await render(<Home />);
    await flush();
    expect(screen.getByTestId("practice-1")).toBeTruthy();
    expect(asked.filter((p) => p.startsWith("/stats"))).toEqual(["/stats"]);
  });

  test("a refetch never switches the window of a tab already open", async () => {
    await signedInStats(idle());
    await act(async () => openTab("trends"));
    expect(selected()).toEqual(["stats-window-3m"]);
    reply = windowed();
    await act(async () => changed());
    await flush();
    expect(screen.getByText("Full deck · 2 games")).toBeTruthy();
    expect(selected()).toEqual(["stats-window-3m"]);
  });

  test("a tab with no data chooses its window when its first games arrive", async () => {
    await signedInStats({
      ...windowed(),
      multiplayer: emptyStats.multiplayer,
      trends: windowed().trends.filter((r) => r.mode !== "multiplayer"),
    });
    await act(async () => openTab("multiplayer"));
    expect(screen.queryAllByRole("radio")).toEqual([]);
    expect(screen.getByText("Play a game with friends to start your record")).toBeTruthy();
    reply = windowed();
    await act(async () => changed());
    await flush();
    expect(screen.getByTestId("stats-tab-multiplayer")).toHaveProp("accessibilityState", {
      selected: true,
    });
    expect(selected()).toEqual(["stats-window-30d"]);
  });

  test("an older server does not freeze the window before a newer reply arrives", async () => {
    weaknessSince = null;
    await signedInStats(windowed());
    expect(screen.getByTestId("stats-tab-multiplayer")).toHaveProp("accessibilityState", {
      selected: true,
    });
    expect(screen.queryAllByRole("radio")).toEqual([]);
    weaknessSince = () => quiet(5);
    await act(async () => changed());
    await flush();
    expect(screen.getByTestId("stats-tab-multiplayer")).toHaveProp("accessibilityState", {
      selected: true,
    });
    expect(selected()).toEqual(["stats-window-30d"]);
  });

  test("a wider choice on one tab carries to the next", async () => {
    await signedInStats(windowed());
    await act(async () => openTab("trends"));
    await pick("all");
    await act(async () => openTab("weakness"));
    expect(selected()).toEqual(["stats-window-all"]);
  });

  test("the rating chart follows the date each game was played on, like the games", async () => {
    const s = windowed();
    // Played before midnight, or in another time zone: the day differs from `at` here.
    s.multiplayer.ratingHistory = [5, 4].map((n) => ({
      at: daysAgo(n).getTime(),
      localDate: day(40),
      rating: n,
    }));
    await signedInStats(s);
    await act(async () => openTab("multiplayer"));
    await pick("3m");
    expect(screen.getByTestId("rating-history")).toBeTruthy();
    await pick("30d");
    expect(screen.queryByTestId("rating-history")).toBeNull();
  });

  test("coming back on another day asks for that day's windows", async () => {
    const { calls } = (AppState.addEventListener as jest.Mock).mock;
    const before = calls.length;
    await signedInStats(windowed());
    await act(async () => openTab("weakness"));
    await showNumbers();
    expect(screen.getByText(/Found 20% of 5 chances/)).toBeTruthy();
    expect(starts()).toHaveLength(1);
    const resume = () =>
      act(async () => calls.slice(before).forEach(([, f]) => (f as (s: string) => void)("active")));
    await resume();
    expect(starts()).toHaveLength(1);
    const tomorrow = daysAgo(-1);
    jest.useFakeTimers({
      doNotFake: ["setTimeout", "setImmediate", "nextTick", "queueMicrotask"],
      now: tomorrow,
    });
    try {
      await resume();
      await flush();
      expect(screen.getByText(/Found 20% of 5 chances/)).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
    expect(starts()).toEqual([expect.any(String), windowStart("3m", tomorrow)]);
  });

  test("leaving stats removes its app-state listener", async () => {
    reply = windowed();
    await act(async () => mockAuthState.setUser("me"));
    const { results } = (AppState.addEventListener as jest.Mock).mock;
    const before = results.length;
    await render(<StatsScreen />);
    await flush();
    const subs = results.slice(before).map((r) => r.value as { remove: jest.Mock });
    expect(subs).toHaveLength(1);
    await screen.unmount();
    expect(subs[0].remove).toHaveBeenCalledTimes(1);
  });

  test("a reply for the last account never shows after a switch", async () => {
    // The first account's stats reply waits until the next account is on screen.
    const release = holdNextStats();
    reply = windowed();
    await act(async () => mockAuthState.setUser("me"));
    await render(<StatsScreen />);
    await flush();
    expect(screen.getByText("Loading…")).toBeTruthy();
    reply = emptyStats;
    await act(async () => mockAuthState.setUser("other"));
    await flush();
    await act(async () => release());
    await flush();
    expect(screen.getByText(EMPTY)).toBeTruthy();
    expect(screen.queryAllByRole("tab")).toEqual([]);
  });

  test("a failed load says so, and a failed refetch keeps the stats and window on screen", async () => {
    const answer = global.fetch;
    const down = (async (url: string) =>
      new URL(url).pathname.endsWith("/stats")
        ? Response.json({ error: "down" }, { status: 500 })
        : answer(url)) as unknown as typeof fetch;
    global.fetch = down;
    await signedInStats(idle());
    expect(screen.getByText("Couldn't load your stats")).toBeTruthy();

    global.fetch = answer;
    await act(async () => changed());
    await flush();
    await act(async () => openTab("trends"));
    expect(selected()).toEqual(["stats-window-3m"]);
    expect(screen.getByText("Full deck · 1 game")).toBeTruthy();

    global.fetch = down;
    await act(async () => changed());
    await flush();
    expect(screen.getByText("Full deck · 1 game")).toBeTruthy();
    expect(selected()).toEqual(["stats-window-3m"]);
  });

  test("an unknown saved window opens on 30 days", async () => {
    // Saved by a version with other windows.
    updateSettings({ statsWindow: "1y" as StatsWindow });
    await signedInStats(windowed());
    await act(async () => openTab("trends"));
    expect(selected()).toEqual(["stats-window-30d"]);
  });

  test("a Stats screen left open past midnight asks for the new day's windows", () =>
    lateNight(async () => {
      await signedInStats(windowed());
      expect(starts()).toHaveLength(1);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(2000);
      });
      await flush();
      expect(starts()).toEqual([expect.any(String), windowStart("3m", new Date())]);
    }));

  test("home asks for no windows, so a new day does not make it ask again", () =>
    lateNight(async () => {
      reply = windowed();
      await act(async () => mockAuthState.setUser("me"));
      await render(<Home />);
      await flush();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(2000);
      });
      await flush();
      expect(asked.filter((p) => p.startsWith("/stats"))).toEqual(["/stats"]);
    }));

  test("a reset while Stats is open leaves one message, and the next game starts the visit over", async () => {
    await signedInStats(windowed());
    await act(async () => openTab("trends"));
    await pick("3m");
    reply = emptyStats;
    weaknessSince = () => weaknessProfile(emptyTypeStats());
    await act(async () => resetStats("me"));
    await flush();
    expect(screen.getByText(EMPTY)).toBeTruthy();
    expect(screen.queryAllByRole("tab")).toEqual([]);
    expect(screen.queryAllByRole("radio")).toEqual([]);
    reply = windowed();
    await act(async () => changed());
    await flush();
    // The first tab again, not the one open before the reset, on the saved window.
    expect(screen.getByTestId("stats-tab-multiplayer")).toHaveProp("accessibilityState", {
      selected: true,
    });
    expect(selected()).toEqual(["stats-window-3m"]);
  });

  test("games after a reset order the tabs and choose each tab's window afresh", async () => {
    await signedInStats(idle());
    expect(tabIds()[0]).toBe("stats-tab-multiplayer");
    await act(async () => openTab("trends"));
    expect(selected()).toEqual(["stats-window-3m"]);
    const since = weaknessSince;
    reply = emptyStats;
    weaknessSince = () => weaknessProfile(emptyTypeStats());
    await act(async () => resetStats("me"));
    await flush();
    expect(screen.getByText(EMPTY)).toBeTruthy();
    // Solo games only this time: Multiplayer has nothing to show and goes last.
    const s = windowed();
    reply = {
      ...s,
      multiplayer: emptyStats.multiplayer,
      trends: s.trends.filter((r) => r.mode !== "multiplayer"),
    };
    weaknessSince = since;
    await act(async () => changed());
    await flush();
    expect(tabIds()).toEqual(
      ["trends", "weakness", "activity", "multiplayer"].map((t) => `stats-tab-${t}`),
    );
    expect(screen.getByTestId("stats-tab-trends")).toHaveProp("accessibilityState", {
      selected: true,
    });
    // These games are recent, so Trends no longer needs the 3 months it widened to before.
    expect(selected()).toEqual(["stats-window-30d"]);
  });

  test("a slow reply arriving after a newer one is dropped", async () => {
    await signedInStats(idle());
    await act(async () => openTab("trends"));
    expect(screen.getByText("Full deck · 1 game")).toBeTruthy();
    // This refetch's reply waits until the request sent after it has been answered.
    const release = holdNextStats();
    await act(async () => changed());
    await flush();
    reply = windowed();
    await act(async () => changed());
    await flush();
    expect(screen.getByText("Full deck · 2 games")).toBeTruthy();
    await act(async () => release());
    await flush();
    expect(screen.getByText("Full deck · 2 games")).toBeTruthy();
  });

  test("a clock set back while Stats is open still catches the next midnight", () =>
    lateNight(async (at) => {
      await signedInStats(windowed());
      // An hour back: the timer set for midnight fires at 23:00, on the same day.
      jest.setSystemTime(at.getTime() - 3_600_000);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(2000);
      });
      await flush();
      expect(starts()).toHaveLength(1);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(3_600_000);
      });
      await flush();
      expect(starts()).toEqual([expect.any(String), windowStart("3m", new Date())]);
    }));

  test("each window's label starts with its visible words, so Voice Control finds it", async () => {
    await signedInStats(windowed());
    expect(screen.getByLabelText("3 months, time range")).toHaveProp("testID", "stats-window-3m");
  });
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
