import { DRILL_ROUNDS, type Mode, type WeaknessRow } from "@set/core";
import { router, Stack } from "expo-router";
import { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Rect, Text as SvgText } from "react-native-svg";
import { useAccount } from "../account";
import { LineChart } from "../components/LineChart";
import { PracticeCard } from "../components/PracticeCard";
import { formatDate, formatMonth, formatWeekday, parseDay } from "../dates";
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

const HAS_DATA: Record<Tab, (s: Stats) => boolean> = {
  Activity: (s) => s.activity.some((a) => a.games > 0),
  Multiplayer: (s) => s.multiplayer.games > 0,
  Trends: (s) => s.trends.length > 0,
  Weakness: (s) => s.weakness.rows.some((r) => r.opportunities > 0 || r.drillAccuracy !== null),
};

/**
 * Tabs with data first, in TABS order, except that Multiplayer leads when most of the player's
 * games are multiplayer; tabs with nothing to show go last.
 */
function tabOrder(s: Stats): Tab[] {
  const solo = s.trends.reduce((n, r) => n + (r.mode === "multiplayer" ? 0 : r.games), 0);
  const rank = (t: Tab) =>
    (t === "Multiplayer" && s.multiplayer.games > solo ? -1 : TABS.indexOf(t)) +
    (HAS_DATA[t](s) ? 0 : TABS.length);
  return [...TABS].sort((a, b) => rank(a) - rank(b));
}

/** Reqs 31-34. Sign-in required; guests see the teaser (spec UI/UX). */
export default function StatsScreen() {
  const account = useAccount();
  const colors = useColors();
  const accents = useAccents();
  const { error, stats } = useStats(account?.uid);
  // Ordered once per visit, when stats first arrive, so tabs never jump while being read.
  const [order, setOrder] = useState<readonly Tab[] | null>(null);
  if (stats && !order) setOrder(tabOrder(stats));
  const tabs = order ?? TABS;
  const [picked, setPicked] = useState<Tab | null>(null);
  const tab = picked ?? tabs[0];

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
          {tabs.map((t) => (
            <Pressable
              key={t}
              testID={`stats-tab-${t.toLowerCase()}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}
              onPress={() => setPicked(t)}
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
  better: "higher" | "lower";
  /** Values in captions. */
  format: (n: number) => string;
  /** testID suffix. */
  key: string;
  steps: number[];
  /** Y-axis labels; coarser than `format`. */
  tick: (n: number) => string;
  title: string;
};

const sets = (n: number) => `${n.toFixed(n % 1 ? 1 : 0)} sets`;
const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const pct = (n: number | null) => (n === null ? "-" : `${Math.round(n * 100)}%`);
const secs = (n: number | null) => (n === null ? "-" : `${(n / 1000).toFixed(1)} s`);

const time = (title: string): Metric => ({
  avg: (r) => r.avgDurationMs,
  best: (r) => r.minDurationMs,
  better: "lower",
  format: formatMs,
  key: "time",
  steps: [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].map((s) => s * 1000),
  tick: clock,
  title,
});
const found = (title: string, key: string): Metric => ({
  avg: (r) => r.avgScore,
  best: (r) => r.maxScore,
  better: "higher",
  format: sets,
  key,
  steps: [1, 2, 5, 10, 20, 50],
  tick: sets,
  title,
});
const accuracy: Metric = {
  avg: (r) => (r.avgScore === null ? null : r.avgScore / DRILL_ROUNDS),
  best: (r) => (r.maxScore === null ? null : r.maxScore / DRILL_ROUNDS),
  better: "higher",
  format: pct,
  key: "accuracy",
  steps: [0.05, 0.1, 0.2, 0.25, 0.5],
  tick: pct,
  title: "Answers right",
};
const answerTime: Metric = {
  avg: (r) => r.avgMeanMs,
  best: (r) => r.minMeanMs,
  better: "lower",
  format: (n) => `${(n / 1000).toFixed(2)} s`,
  key: "answer-time",
  steps: [100, 200, 500, 1000, 2000, 5000],
  tick: secs,
  title: "Time per answer",
};

/** Req 31: each mode's primary metric; drills chart accuracy and answer time. */
const TRENDS: { metrics: Metric[]; mode: string; title: string }[] = [
  { metrics: [time("Time to clear the deck")], mode: "full", title: MODE_TITLES.full },
  { metrics: [found("Sets found", "sets")], mode: "trial60", title: MODE_TITLES.trial60 },
  { metrics: [found("Sets found", "sets")], mode: "trial180", title: MODE_TITLES.trial180 },
  { metrics: [time("Time to find every set")], mode: "findall", title: MODE_TITLES.findall },
  { metrics: [time("Time to find every set")], mode: "daily", title: MODE_TITLES.daily },
  { metrics: [accuracy, answerTime], mode: "isset", title: MODE_TITLES.isset },
  { metrics: [accuracy, answerTime], mode: "third", title: MODE_TITLES.third },
  {
    metrics: [found("Sets per game", "sets-per-game")],
    mode: "multiplayer",
    title: "Multiplayer",
  },
];

const games = (rows: TrendRow[]) => rows.reduce((n, r) => n + r.games, 0);

/** Most-played modes first. */
function Trends({ stats }: { stats: Stats }) {
  const accents = useAccents();
  const shown = TRENDS.map((t) => ({ ...t, rows: stats.trends.filter((r) => r.mode === t.mode) }))
    .filter((t) => t.rows.length > 0)
    .sort((a, b) => games(b.rows) - games(a.rows));
  if (shown.length === 0) return <Empty ink={TAB_INK.Trends} />;
  return (
    <View testID="stats-trends" style={styles.section}>
      {shown.map((t) => {
        const ink = accents.text[t.mode === "multiplayer" ? ACTION_INK : MODE_INK[t.mode as Mode]];
        return (
          <ListSection
            key={t.mode}
            header={`${t.title} · ${plural(games(t.rows), "game")}`}
            headerColor={ink}
          >
            {t.metrics.map((m) => (
              <TrendChart key={m.key} color={ink} metric={m} mode={t.mode} rows={t.rows} />
            ))}
          </ListSection>
        );
      })}
    </View>
  );
}

function TrendChart({
  color,
  metric: m,
  mode,
  rows,
}: {
  color: string;
  metric: Metric;
  mode: string;
  rows: TrendRow[];
}) {
  const colors = useColors();
  const best = rows.map(m.best);
  const avg = rows.map(m.avg);
  // With one game a day, the day's best is its average: a second line would only repeat it.
  const single = rows.every((r) => r.games === 1);
  const known = best.filter((v): v is number => v !== null);
  const bestEver = known.length ? (m.better === "lower" ? Math.min : Math.max)(...known) : null;
  const last = rows.at(-1)!;
  const lastBest = best.at(-1);
  const lastAvg = avg.at(-1);
  const latest =
    lastBest == null
      ? "-"
      : last.games === 1
        ? m.format(lastBest)
        : `best ${m.format(lastBest)}, average ${lastAvg == null ? "-" : m.format(lastAvg)} (${last.games} games)`;
  return (
    <View testID={`trend-${mode}-${m.key}`} style={styles.chart}>
      <View style={styles.chartTitle}>
        <Text style={[typography.headline, { color: colors.label }]}>{m.title}</Text>
        <Text style={[typography.footnote, { color: colors.secondaryLabel }]}>
          {m.better === "lower" ? "Lower is better" : "Higher is better"}
        </Text>
      </View>
      <LineChart
        color={color}
        xs={rows.map((r) => parseDay(r.localDate).getTime())}
        series={
          single
            ? [{ values: best }]
            : [
                { label: "Best of the day", values: best },
                { label: "Day's average", values: avg },
              ]
        }
        format={m.tick}
        steps={m.steps}
      />
      <Text style={[typography.footnote, numeric, { color: colors.secondaryLabel }]}>
        {`Best ever: ${bestEver === null ? "-" : m.format(bestEver)}\nLast played ${formatDate(last.localDate)}: ${latest}`}
      </Text>
    </View>
  );
}

/** Req 32: per-type find rates, weak flags, drill stats, and "Practice this". Weakest first. */
function Weakness({ stats }: { stats: Stats }) {
  const accents = useAccents();
  const { overallRate, practice, rows } = stats.weakness;
  const shown = rows
    .filter((r) => r.opportunities > 0 || r.drillAccuracy !== null)
    .sort((a, b) => (a.rate ?? Infinity) - (b.rate ?? Infinity));
  if (shown.length === 0) return <Empty ink={TAB_INK.Weakness} />;
  return (
    <View testID="stats-weakness" style={styles.section}>
      <ListSection footer="How often you took a set of each kind while one was on the board. Kinds well below your overall rate are marked weak.">
        <ListRow
          title="Sets you found"
          accessory={
            <Text style={[typography.headline, numeric, { color: accents.text[TAB_INK.Weakness] }]}>
              {pct(overallRate)}
            </Text>
          }
        />
      </ListSection>
      {practice.map((mask) => (
        <PracticeCard key={mask} mask={mask} title="Practice a weak spot" />
      ))}
      <ListSection header="Each kind of set">
        {shown.map((r) => (
          <TypeRow key={r.mask} row={r} />
        ))}
      </ListSection>
    </View>
  );
}

function TypeRow({ row: r }: { row: WeaknessRow }) {
  const accents = useAccents();
  return (
    <ListRow
      testID={`weakness-${r.mask}`}
      title={typeName(r.mask)}
      subtitle={typeSubtitle(r)}
      accessory={
        r.flagged ? (
          <Text style={[typography.subheadline, { color: accents.text[DRILL_INK] }]}>Weak</Text>
        ) : undefined
      }
    />
  );
}

/** Each figure appears only once it has data, rather than as a "-" placeholder. */
function typeSubtitle(r: WeaknessRow): string {
  const lines = [];
  if (r.opportunities > 0)
    lines.push(
      `Found ${pct(r.rate)} of ${plural(r.opportunities, "chance")}` +
        (r.meanMs === null ? "" : `, ${secs(r.meanMs)} to spot`),
    );
  if (r.drillAccuracy !== null)
    lines.push(
      `Drills: ${pct(r.drillAccuracy)} right` +
        (r.drillMeanMs === null ? "" : `, ${secs(r.drillMeanMs)} per answer`),
    );
  return lines.join("\n");
}

function StatRow({ label, testID, value }: { label: string; testID?: string; value: string }) {
  const colors = useColors();
  return (
    <ListRow
      title={label}
      accessory={
        <Text testID={testID} style={[typography.headline, numeric, { color: colors.label }]}>
          {value}
        </Text>
      }
    />
  );
}

/** Req 33: games, wins, sets per game, and the rating with its history. */
function Multiplayer({ stats }: { stats: Stats }) {
  const accents = useAccents();
  const m = stats.multiplayer;
  if (m.games === 0) return <Empty ink={TAB_INK.Multiplayer} />;
  return (
    <View testID="stats-multiplayer" style={styles.section}>
      <ListSection footer="Your rating goes up when you win and down when you lose. Results against higher-rated players count for more.">
        <StatRow label="Games played" value={String(m.games)} />
        <StatRow label="Wins" value={`${m.wins} (${Math.round((m.wins / m.games) * 100)}%)`} />
        <StatRow label="Sets per game" value={(m.setsPerGame ?? 0).toFixed(1)} />
        <StatRow label="Rating" testID="stats-rating" value={String(m.rating ?? "-")} />
      </ListSection>
      {m.ratingHistory.length > 1 && (
        <ListSection header="Rating over time" headerColor={accents.text[ACTION_INK]}>
          <View style={styles.chart}>
            <LineChart
              color={accents.text[ACTION_INK]}
              testID="rating-history"
              xs={m.ratingHistory.map((h) => h.at)}
              series={[{ values: m.ratingHistory.map((h) => h.rating) }]}
              format={String}
              steps={[1, 2, 5, 10, 20, 50, 100]}
            />
          </View>
        </ListSection>
      )}
    </View>
  );
}

const WEEKS = 52;
const CELL = 13;
const PITCH = CELL + 3;
const LABEL_H = 18;
// Games in a day mapped to a shade; 4 or more is the full color.
const SHADES = [0, 0.35, 0.6, 0.8, 1];

/** Req 34: games per local day over the last 52 weeks, one column per week, scrolled to today. */
function Activity({ stats }: { stats: Stats }) {
  const colors = useColors();
  const accents = useAccents();
  const ink = accents.text[TAB_INK.Activity];
  const scroll = useRef<ScrollViewInstance>(null);

  // Local calendar arithmetic (new Date(y, m, d + i)) has no DST drift; row 0 is Sunday.
  const now = new Date();
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - now.getDay() - (WEEKS - 1) * 7,
  );
  const dayAt = (i: number) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
  const count = now.getDay() + (WEEKS - 1) * 7 + 1;
  const byDate = new Map(stats.activity.map((a) => [a.localDate, a.games]));
  const days = Array.from({ length: count }, (_, i) => byDate.get(localDate(dayAt(i))) ?? 0);
  const total = days.reduce((a, b) => a + b, 0);
  if (total === 0) return <Empty ink={TAB_INK.Activity} />;
  const played = days.filter((g) => g > 0).length;
  const shade = (g: number) => SHADES[Math.min(g, SHADES.length - 1)];

  // A month's label sits over the first week column that starts in its first seven days.
  const months = Array.from({ length: WEEKS }, (_, w) => dayAt(w * 7)).flatMap((d, w) =>
    d.getDate() <= 7 ? [{ label: formatMonth(d), w }] : [],
  );
  const gridH = LABEL_H + 7 * PITCH;
  return (
    <View testID="stats-activity" style={styles.section}>
      <ListSection>
        <StatRow label="Games in the last year" value={String(total)} />
        <StatRow label="Days played" value={String(played)} />
      </ListSection>
      <ListSection header="Games per day" headerColor={ink}>
        <View style={styles.chart}>
          <View style={styles.heatmap}>
            <Svg width={30} height={gridH}>
              {[1, 3, 5].map((row) => (
                <SvgText
                  key={row}
                  x={0}
                  y={LABEL_H + row * PITCH + CELL - 2}
                  fill={colors.secondaryLabel}
                  fontSize={typography.caption1.fontSize}
                >
                  {formatWeekday(dayAt(row))}
                </SvgText>
              ))}
            </Svg>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              ref={scroll}
              onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
            >
              <Svg
                testID="activity-heatmap"
                accessibilityLabel={`${plural(total, "game")} on ${plural(played, "day")} in the last year`}
                width={WEEKS * PITCH}
                height={gridH}
              >
                {months.map(({ label, w }) => (
                  <SvgText
                    key={w}
                    x={w * PITCH}
                    y={typography.caption1.fontSize}
                    fill={colors.secondaryLabel}
                    fontSize={typography.caption1.fontSize}
                  >
                    {label}
                  </SvgText>
                ))}
                {days.map((g, i) => (
                  <Rect
                    key={i}
                    x={Math.floor(i / 7) * PITCH}
                    y={LABEL_H + (i % 7) * PITCH}
                    width={CELL}
                    height={CELL}
                    rx={3}
                    fill={g === 0 ? colors.fill : ink}
                    fillOpacity={g === 0 ? 1 : shade(g)}
                  />
                ))}
              </Svg>
            </ScrollView>
          </View>
          <View style={styles.scale}>
            <Text style={[typography.caption1, { color: colors.secondaryLabel }]}>None</Text>
            <Svg width={SHADES.length * PITCH} height={CELL}>
              {SHADES.map((o, k) => (
                <Rect
                  key={k}
                  x={k * PITCH}
                  width={CELL}
                  height={CELL}
                  rx={3}
                  fill={k === 0 ? colors.fill : ink}
                  fillOpacity={k === 0 ? 1 : o}
                />
              ))}
            </Svg>
            <Text style={[typography.caption1, { color: colors.secondaryLabel }]}>4+ games</Text>
          </View>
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
  chart: { padding: space.lg, gap: space.md },
  chartTitle: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  heatmap: { flexDirection: "row" },
  note: { textAlign: "center" },
  scale: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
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
