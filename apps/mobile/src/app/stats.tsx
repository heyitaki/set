import { DRILL_ROUNDS, type WeaknessRow } from "@trios/core";
import { Link, Stack } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { useAccount } from "../account";
import { LineChart } from "../components/LineChart";
import { PracticeCard } from "../components/PracticeCard";
import { localDate } from "../db";
import { formatMs, MODE_TITLES, typeName } from "../modes";
import { type Stats, type TrendRow, useStats } from "../stats";

const TABS = ["Trends", "Weakness", "Multiplayer", "Activity"] as const;
type Tab = (typeof TABS)[number];

const EMPTY = "Play a game to start tracking";
const BEST = "#222";
const AVG = "#888";

/** Reqs 31-34. Sign-in required; guests see the teaser (spec UI/UX). */
export default function StatsScreen() {
  const account = useAccount();
  const { error, stats } = useStats(account?.uid);
  const [tab, setTab] = useState<Tab>("Trends");

  let body;
  if (!account) {
    body = (
      <View testID="stats-teaser" style={styles.center}>
        <Text style={styles.line}>Sign in to see your stats</Text>
        <Link testID="stats-sign-in" href="/sign-in" style={styles.link}>
          Sign in
        </Link>
      </View>
    );
  } else if (!stats) {
    body = <Text style={styles.line}>{error ? "Couldn't load your stats" : "Loading…"}</Text>;
  } else {
    const Body = BODIES[tab];
    body = <Body stats={stats} />;
  }

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Stats" }} />
      {account && (
        <View accessibilityRole="tablist" style={styles.tabs}>
          {TABS.map((t) => (
            <Pressable
              key={t}
              testID={`stats-tab-${t.toLowerCase()}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}
              onPress={() => setTab(t)}
              style={[styles.tab, tab === t && styles.tabOn]}
            >
              <Text style={tab === t ? styles.tabTextOn : undefined}>{t}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {body}
    </ScrollView>
  );
}

const Empty = () => (
  <Text testID="stats-empty" style={styles.line}>
    {EMPTY}
  </Text>
);

type Metric = {
  avg: (r: TrendRow) => number | null;
  best: (r: TrendRow) => number | null;
  format: (n: number) => string;
  label: string;
};

const sets = (n: number) => `${n.toFixed(n % 1 ? 1 : 0)} sets`;
const time: Pick<Metric, "avg" | "best" | "format"> = {
  avg: (r) => r.avgDurationMs,
  best: (r) => r.minDurationMs,
  format: formatMs,
};
const score = { avg: (r: TrendRow) => r.avgScore, best: (r: TrendRow) => r.maxScore };
const accuracy: Metric = {
  avg: (r) => (r.avgScore === null ? null : r.avgScore / DRILL_ROUNDS),
  best: (r) => (r.maxScore === null ? null : r.maxScore / DRILL_ROUNDS),
  format: (n) => `${Math.round(n * 100)}%`,
  label: "accuracy",
};
const meanMs: Metric = {
  avg: (r) => r.avgMeanMs,
  best: (r) => r.minMeanMs,
  format: (n) => `${(n / 1000).toFixed(2)} s`,
  label: "mean answer time",
};

/** Req 31: each mode's primary metric; drills chart accuracy and mean ms. */
const TRENDS: { metrics: Metric[]; mode: string; title: string }[] = [
  { metrics: [{ ...time, label: "time" }], mode: "full", title: MODE_TITLES.full },
  {
    metrics: [{ ...score, format: sets, label: "sets" }],
    mode: "trial60",
    title: MODE_TITLES.trial60,
  },
  {
    metrics: [{ ...score, format: sets, label: "sets" }],
    mode: "trial180",
    title: MODE_TITLES.trial180,
  },
  { metrics: [{ ...time, label: "time" }], mode: "findall", title: MODE_TITLES.findall },
  { metrics: [{ ...time, label: "time" }], mode: "daily", title: MODE_TITLES.daily },
  { metrics: [accuracy, meanMs], mode: "isset", title: MODE_TITLES.isset },
  { metrics: [accuracy, meanMs], mode: "third", title: MODE_TITLES.third },
  {
    metrics: [{ ...score, format: sets, label: "sets per game" }],
    mode: "multiplayer",
    title: "Multiplayer",
  },
];

function Trends({ stats }: { stats: Stats }) {
  const shown = TRENDS.map((t) => ({
    ...t,
    rows: stats.trends.filter((r) => r.mode === t.mode),
  })).filter((t) => t.rows.length > 0);
  if (shown.length === 0) return <Empty />;
  return (
    <View testID="stats-trends" style={styles.section}>
      <Text style={styles.legend}>Solid: best per day. Dashed: average per day.</Text>
      {shown.map((t) =>
        t.metrics.map((m) => {
          const best = t.rows.map(m.best);
          const avg = t.rows.map(m.avg);
          const lastBest = best.at(-1);
          const lastAvg = avg.at(-1);
          return (
            <View key={`${t.mode}-${m.label}`} testID={`trend-${t.mode}-${m.label}`}>
              <Text style={styles.heading}>
                {t.title}, {m.label}
              </Text>
              <LineChart
                series={[
                  { color: BEST, values: best },
                  { color: AVG, dashed: true, values: avg },
                ]}
              />
              <Text style={styles.small}>
                {t.rows.at(-1)!.localDate}: best {lastBest == null ? "-" : m.format(lastBest)},
                average {lastAvg == null ? "-" : m.format(lastAvg)}
              </Text>
            </View>
          );
        }),
      )}
    </View>
  );
}

const pct = (n: number | null) => (n === null ? "-" : `${Math.round(n * 100)}%`);
const secs = (n: number | null) => (n === null ? "-" : `${(n / 1000).toFixed(1)} s`);

/** Req 32: per-type take rates, weak flags, drill stats, and "Practice this". */
function Weakness({ stats }: { stats: Stats }) {
  const { overallRate, practice, rows } = stats.weakness;
  const shown = rows.filter((r) => r.opportunities > 0 || r.drillAccuracy !== null);
  if (shown.length === 0) return <Empty />;
  return (
    <View testID="stats-weakness" style={styles.section}>
      <Text style={styles.line}>Overall take rate {pct(overallRate)}</Text>
      {practice.map((mask) => (
        <PracticeCard key={mask} mask={mask} />
      ))}
      {shown.map((r) => (
        <TypeRow key={r.mask} row={r} />
      ))}
    </View>
  );
}

function TypeRow({ row: r }: { row: WeaknessRow }) {
  return (
    <View testID={`weakness-${r.mask}`} style={styles.row}>
      <Text style={styles.heading}>
        {typeName(r.mask)}
        {r.flagged ? " (weak)" : ""}
      </Text>
      <Text style={styles.small}>
        Take rate {pct(r.rate)} of {r.opportunities} chances, {secs(r.meanMs)} per take
      </Text>
      {r.drillAccuracy !== null && (
        <Text style={styles.small}>
          Drills {pct(r.drillAccuracy)} correct, {secs(r.drillMeanMs)} per answer
        </Text>
      )}
    </View>
  );
}

/** Req 33: games, wins, sets per game, and the rating with its history. */
function Multiplayer({ stats }: { stats: Stats }) {
  const m = stats.multiplayer;
  if (m.games === 0) return <Empty />;
  return (
    <View testID="stats-multiplayer" style={styles.section}>
      <Text style={styles.line}>Games {m.games}</Text>
      <Text style={styles.line}>Wins {m.wins}</Text>
      <Text style={styles.line}>Sets per game {(m.setsPerGame ?? 0).toFixed(1)}</Text>
      <Text testID="stats-rating" style={styles.line}>
        Rating {m.rating ?? "-"}
      </Text>
      {m.ratingHistory.length > 1 && (
        <LineChart
          testID="rating-history"
          series={[{ color: BEST, values: m.ratingHistory.map((h) => h.rating) }]}
        />
      )}
    </View>
  );
}

const DAY_MS = 86_400_000;
const WEEKS = 52;
const CELL = 11;
const SHADES = ["#eee", "#c6e48b", "#7bc96f", "#239a3b", "#196127"];
const shade = (games: number) => SHADES[Math.min(games, 4)];

/** Req 34: games per local day over the last 52 weeks, one column per week. */
function Activity({ stats }: { stats: Stats }) {
  // yyyy-mm-dd parsed as UTC, so day arithmetic has no DST shifts.
  const today = Date.parse(`${localDate(new Date())}T00:00:00Z`);
  const start = today - (new Date(today).getUTCDay() + (WEEKS - 1) * 7) * DAY_MS;
  const day = (i: number) => new Date(start + i * DAY_MS).toISOString().slice(0, 10);
  const byDate = new Map(stats.activity.map((a) => [a.localDate, a.games]));
  const days = Math.round((today - start) / DAY_MS) + 1;
  let total = 0;
  for (let i = 0; i < days; i++) total += byDate.get(day(i)) ?? 0;
  if (total === 0) return <Empty />;
  return (
    <View testID="stats-activity" style={styles.section}>
      <Text style={styles.line}>
        {total} {total === 1 ? "game" : "games"} in the last year
      </Text>
      <Svg
        testID="activity-heatmap"
        width="100%"
        height={7 * CELL}
        viewBox={`0 0 ${WEEKS * CELL} ${7 * CELL}`}
      >
        {Array.from({ length: days }, (_, i) => (
          <Rect
            key={i}
            x={Math.floor(i / 7) * CELL}
            y={(i % 7) * CELL}
            width={CELL - 2}
            height={CELL - 2}
            fill={shade(byDate.get(day(i)) ?? 0)}
          />
        ))}
      </Svg>
    </View>
  );
}

const BODIES: Record<Tab, (p: { stats: Stats }) => React.ReactNode> = {
  Activity,
  Multiplayer,
  Trends,
  Weakness,
};

const styles = StyleSheet.create({
  center: { alignItems: "center", gap: 12, paddingTop: 48 },
  heading: { fontSize: 16, fontWeight: "600" },
  legend: { color: "#666", fontSize: 13 },
  line: { fontSize: 16 },
  link: { fontSize: 18, fontWeight: "600" },
  row: { gap: 2 },
  screen: { gap: 16, padding: 16 },
  section: { gap: 16 },
  small: { color: "#444", fontSize: 13 },
  tab: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  tabOn: { backgroundColor: "#222" },
  tabTextOn: { color: "#fff" },
  tabs: { flexDirection: "row", justifyContent: "space-between" },
});
