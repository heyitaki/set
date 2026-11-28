import { DRILL_ROUNDS, type Mode, type WeaknessRow } from "@set/core";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { useAccount } from "../account";
import { LineChart } from "../components/LineChart";
import { PracticeCard } from "../components/PracticeCard";
import { localDate } from "../db";
import { formatMs, MODE_INK, MODE_TITLES, plural, typeName } from "../modes";
import { type Stats, type TrendRow, useStats } from "../stats";
import {
  ACTION_INK,
  Button,
  DRILL_INK,
  IconTile,
  type Ink,
  ListRow,
  ListSection,
  minTarget,
  numeric,
  radius,
  Screen,
  SOLO_INK,
  space,
  typography,
  useAccents,
  useColors,
} from "../ui";

const TABS = ["Trends", "Weakness", "Multiplayer", "Activity"] as const;
type Tab = (typeof TABS)[number];
// Progress is green, weakness belongs to the red drills, multiplayer to purple friends.
const TAB_INK: Record<Tab, Ink> = {
  Activity: SOLO_INK,
  Multiplayer: ACTION_INK,
  Trends: SOLO_INK,
  Weakness: DRILL_INK,
};

const EMPTY = "Play a game to start tracking";

/** Reqs 31-34. Sign-in required; guests see the teaser (spec UI/UX). */
export default function StatsScreen() {
  const account = useAccount();
  const colors = useColors();
  const accents = useAccents();
  const { error, stats } = useStats(account?.uid);
  const [tab, setTab] = useState<Tab>("Trends");

  let body;
  if (!account) {
    body = (
      <View testID="stats-teaser" style={styles.center}>
        <IconTile name="chart.bar.fill" color={accents.fill[SOLO_INK]} size={64} />
        <Text style={[typography.body, styles.note, { color: colors.secondaryLabel }]}>
          Sign in to see your stats
        </Text>
        <Button
          testID="stats-sign-in"
          title="Sign in"
          ink={SOLO_INK}
          onPress={() => router.push("/sign-in")}
        />
      </View>
    );
  } else if (!stats) {
    body = (
      <View style={styles.center}>
        <Text style={[typography.body, styles.note, { color: colors.secondaryLabel }]}>
          {error ? "Couldn't load your stats" : "Loading…"}
        </Text>
      </View>
    );
  } else {
    const Body = BODIES[tab];
    body = <Body stats={stats} />;
  }

  return (
    <Screen contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Stats", headerLargeTitle: true }} />
      {account && (
        <View accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: colors.fill }]}>
          {TABS.map((t) => (
            <Pressable
              key={t}
              testID={`stats-tab-${t.toLowerCase()}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}
              onPress={() => setTab(t)}
              style={({ pressed }) => [
                styles.tab,
                { opacity: pressed ? 0.6 : 1 },
                tab === t && { backgroundColor: accents.fill[TAB_INK[t]] },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  typography.subheadline,
                  styles.note,
                  tab === t
                    ? { color: "#FFFFFF", fontWeight: typography.headline.fontWeight }
                    : { color: colors.label },
                ]}
              >
                {t}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      {body}
    </Screen>
  );
}

function Empty({ ink }: { ink: Ink }) {
  const colors = useColors();
  const accents = useAccents();
  return (
    <View style={styles.center}>
      <IconTile name="chart.line.uptrend.xyaxis" color={accents.fill[ink]} size={64} />
      <Text
        testID="stats-empty"
        style={[typography.body, styles.note, { color: colors.secondaryLabel }]}
      >
        {EMPTY}
      </Text>
    </View>
  );
}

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
  const colors = useColors();
  const accents = useAccents();
  const shown = TRENDS.map((t) => ({
    ...t,
    rows: stats.trends.filter((r) => r.mode === t.mode),
  })).filter((t) => t.rows.length > 0);
  if (shown.length === 0) return <Empty ink={TAB_INK.Trends} />;
  return (
    <View testID="stats-trends" style={styles.section}>
      <Text style={[typography.footnote, styles.inset, { color: colors.secondaryLabel }]}>
        Solid: best per day. Dashed: average per day.
      </Text>
      {shown.map((t) =>
        t.metrics.map((m) => {
          const best = t.rows.map(m.best);
          const avg = t.rows.map(m.avg);
          const lastBest = best.at(-1);
          const lastAvg = avg.at(-1);
          const ink =
            accents.text[t.mode === "multiplayer" ? ACTION_INK : MODE_INK[t.mode as Mode]];
          return (
            <ListSection
              key={`${t.mode}-${m.label}`}
              header={`${t.title}, ${m.label}`}
              headerColor={ink}
            >
              <View testID={`trend-${t.mode}-${m.label}`} style={styles.chart}>
                <LineChart
                  color={ink}
                  series={[{ values: best }, { dashed: true, values: avg }]}
                  format={m.format}
                />
                <Text style={[typography.caption1, { color: colors.secondaryLabel }]}>
                  {t.rows.at(-1)!.localDate}: best {lastBest == null ? "-" : m.format(lastBest)},
                  average {lastAvg == null ? "-" : m.format(lastAvg)}
                </Text>
              </View>
            </ListSection>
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
  const accents = useAccents();
  const { overallRate, practice, rows } = stats.weakness;
  const shown = rows.filter((r) => r.opportunities > 0 || r.drillAccuracy !== null);
  if (shown.length === 0) return <Empty ink={TAB_INK.Weakness} />;
  return (
    <View testID="stats-weakness" style={styles.section}>
      <ListSection>
        <ListRow
          title="Overall take rate"
          accessory={
            <Text style={[typography.headline, numeric, { color: accents.text[TAB_INK.Weakness] }]}>
              {pct(overallRate)}
            </Text>
          }
        />
      </ListSection>
      {practice.map((mask) => (
        <PracticeCard key={mask} mask={mask} />
      ))}
      <ListSection>
        {shown.map((r) => (
          <TypeRow key={r.mask} row={r} />
        ))}
      </ListSection>
    </View>
  );
}

function TypeRow({ row: r }: { row: WeaknessRow }) {
  return (
    <ListRow
      testID={`weakness-${r.mask}`}
      title={`${typeName(r.mask)}${r.flagged ? " (weak)" : ""}`}
      subtitle={typeSubtitle(r)}
    />
  );
}

/** Each figure appears only once it has data, rather than as a "-" placeholder. */
function typeSubtitle(r: WeaknessRow): string {
  const lines = [];
  if (r.opportunities > 0)
    lines.push(
      `Take rate ${pct(r.rate)} of ${plural(r.opportunities, "chance")}` +
        (r.meanMs === null ? "" : `, ${secs(r.meanMs)} per take`),
    );
  if (r.drillAccuracy !== null)
    lines.push(
      `Drills ${pct(r.drillAccuracy)} correct` +
        (r.drillMeanMs === null ? "" : `, ${secs(r.drillMeanMs)} per answer`),
    );
  return lines.join("\n");
}

function StatRow({ children, testID }: { children: string; testID?: string }) {
  const colors = useColors();
  return (
    <View style={styles.row}>
      <Text testID={testID} style={[typography.body, numeric, { color: colors.label }]}>
        {children}
      </Text>
    </View>
  );
}

/** Req 33: games, wins, sets per game, and the rating with its history. */
function Multiplayer({ stats }: { stats: Stats }) {
  const accents = useAccents();
  const m = stats.multiplayer;
  if (m.games === 0) return <Empty ink={TAB_INK.Multiplayer} />;
  return (
    <View testID="stats-multiplayer" style={styles.section}>
      <ListSection>
        <StatRow>{`Games ${m.games}`}</StatRow>
        <StatRow>{`Wins ${m.wins}`}</StatRow>
        <StatRow>{`Sets per game ${(m.setsPerGame ?? 0).toFixed(1)}`}</StatRow>
        <StatRow testID="stats-rating">{`Rating ${m.rating ?? "-"}`}</StatRow>
      </ListSection>
      {m.ratingHistory.length > 1 && (
        <ListSection>
          <View style={styles.chart}>
            <LineChart
              color={accents.text[ACTION_INK]}
              testID="rating-history"
              series={[{ values: m.ratingHistory.map((h) => h.rating) }]}
            />
          </View>
        </ListSection>
      )}
    </View>
  );
}

const DAY_MS = 86_400_000;
const WEEKS = 52;
const CELL = 11;

/** Req 34: games per local day over the last 52 weeks, one column per week. */
function Activity({ stats }: { stats: Stats }) {
  const colors = useColors();
  const accents = useAccents();

  // yyyy-mm-dd parsed as UTC, so day arithmetic has no DST shifts.
  const today = Date.parse(`${localDate(new Date())}T00:00:00Z`);
  const start = today - (new Date(today).getUTCDay() + (WEEKS - 1) * 7) * DAY_MS;
  const day = (i: number) => new Date(start + i * DAY_MS).toISOString().slice(0, 10);
  const byDate = new Map(stats.activity.map((a) => [a.localDate, a.games]));
  const days = Math.round((today - start) / DAY_MS) + 1;
  let total = 0;
  for (let i = 0; i < days; i++) total += byDate.get(day(i)) ?? 0;
  if (total === 0) return <Empty ink={TAB_INK.Activity} />;
  return (
    <View testID="stats-activity" style={styles.section}>
      <ListSection>
        <StatRow>{`${plural(total, "game")} in the last year`}</StatRow>
        <View style={styles.chart}>
          <Svg
            testID="activity-heatmap"
            width="100%"
            height={7 * CELL}
            viewBox={`0 0 ${WEEKS * CELL} ${7 * CELL}`}
          >
            {Array.from({ length: days }, (_, i) => {
              const games = byDate.get(day(i)) ?? 0;
              return (
                <Rect
                  key={i}
                  x={Math.floor(i / 7) * CELL}
                  y={(i % 7) * CELL}
                  width={CELL - 2}
                  height={CELL - 2}
                  fill={games === 0 ? colors.fill : accents.text[TAB_INK.Activity]}
                  fillOpacity={games === 0 ? 1 : Math.min(games, 4) / 4}
                />
              );
            })}
          </Svg>
        </View>
      </ListSection>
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
  center: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: space.md,
    padding: space.xl,
  },
  chart: { padding: space.lg, gap: space.sm },
  inset: { marginHorizontal: space.lg },
  note: { textAlign: "center" },
  row: {
    minHeight: 52,
    justifyContent: "center",
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  screen: { flexGrow: 1, paddingTop: space.lg },
  section: { gap: space.lg },
  // flexGrow, not flex: 1. Each tab starts at its label's width and shares out the spare width,
  // so "Multiplayer" fits on one line at iPhone SE width; equal widths wrapped it.
  tab: {
    borderRadius: radius.control,
    flexGrow: 1,
    minHeight: minTarget,
    padding: space.sm,
    justifyContent: "center",
  },
  tabs: {
    flexDirection: "row",
    borderRadius: radius.control,
    padding: space.xs,
    marginHorizontal: space.lg,
  },
});
