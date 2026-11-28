import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { type Ink, numeric, space, typography, useAccents, useColors } from "../ui";

export type Score = { key: string; label: string; score: number };

/**
 * The room scoreboard's look, pending Aki's pick: "ledger" (one line of plain names and scores,
 * the leader in ink), "columns" (each player's score as a big ink numeral over nothing, name
 * above), or "ears" (no row: your score and the race in the HUD's right ear). Unused ones go
 * once one is chosen.
 */
export const SCOREBOARD_STYLE: "ledger" | "columns" | "ears" = "columns";

/** 0 to 1 and back over 700ms each time `score` rises; drives a score's flash. */
function useRise(score: number) {
  const reduce = useReducedMotion();
  const previous = useRef(score);
  const rise = useSharedValue(0);
  useEffect(() => {
    if (score > previous.current) {
      rise.value = withSequence(
        withTiming(1, { duration: 0, reduceMotion: ReduceMotion.Never }),
        withTiming(0, {
          duration: reduce ? 120 : 700,
          easing: Easing.out(Easing.quad),
          reduceMotion: ReduceMotion.Never,
        }),
      );
    }
    previous.current = score;
  }, [reduce, rise, score]);
  return rise;
}

function LedgerEntry({ row, ink, leads }: { row: Score; ink: Ink; leads: boolean }) {
  const colors = useColors();
  const inkText = useAccents().text[ink];
  const rise = useRise(row.score);
  const base = leads ? inkText : colors.label;
  const flash = useAnimatedStyle(() => ({
    color: interpolateColor(rise.value, [0, 1], [base, inkText]),
  }));
  return (
    <View testID={`score-${row.key}`} style={styles.ledgerEntry}>
      <Text
        style={[
          typography.subheadline,
          { color: leads ? inkText : colors.secondaryLabel, fontWeight: leads ? "600" : "400" },
        ]}
      >
        {row.label}{" "}
      </Text>
      <Animated.Text style={[styles.ledgerScore, numeric, flash]}>{row.score}</Animated.Text>
    </View>
  );
}

function Column({ row, ink }: { row: Score; ink: Ink }) {
  const colors = useColors();
  const inkText = useAccents().text[ink];
  const rise = useRise(row.score);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: 1 + rise.value * 0.25 }] }));
  return (
    <Animated.View style={pop}>
      <Text testID={`score-${row.key}`} style={styles.column}>
        <Text style={[styles.columnName, { color: colors.secondaryLabel }]}>{row.label}</Text>
        {"\n"}
        <Text style={[styles.columnScore, numeric, { color: inkText }]}>{row.score}</Text>
      </Text>
    </Animated.View>
  );
}

/** The race in two short lines for the HUD's right ear: your score, then the lead. */
export function earScore(rows: Score[], mine: string): { you: string; race: string } {
  const me = rows.find((r) => r.key === mine)!;
  const others = rows.filter((r) => r !== me).sort((a, b) => b.score - a.score);
  const best = others[0];
  const you = `${me.label} ${me.score}`;
  if (!best) return { you, race: "" };
  if (me.score > best.score) return { you, race: `Leading by ${me.score - best.score}` };
  if (me.score === best.score) return { you, race: "Tied for the lead" };
  return { you, race: `${best.label} leads by ${best.score - me.score}` };
}

export function Scoreboard({ rows }: { rows: Score[] }) {
  const top = Math.max(...rows.map((r) => r.score));
  return (
    <ScrollView
      testID="scoreboard"
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={[
        styles.row,
        { gap: SCOREBOARD_STYLE === "columns" ? space.xl : space.lg },
      ]}
    >
      {/* Each player or team keeps its lobby ink, fixed by join order. Re-sorts jump without a
          layout animation: sliding entries pass through each other. */}
      {rows
        .map((row, i) => ({ ink: (i % 3) as Ink, row }))
        .sort((a, b) => b.row.score - a.row.score)
        .map(({ ink, row }) =>
          SCOREBOARD_STYLE === "columns" ? (
            <Column key={row.key} row={row} ink={ink} />
          ) : (
            <LedgerEntry key={row.key} row={row} ink={ink} leads={top > 0 && row.score === top} />
          ),
        )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  column: { textAlign: "center" },
  columnName: { ...typography.caption1, fontWeight: "600" },
  columnScore: { ...typography.title2 },
  ledgerEntry: { flexDirection: "row", alignItems: "baseline" },
  ledgerScore: { ...typography.headline },
  row: {
    flexGrow: 1,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  scroll: { flexGrow: 0 },
});
