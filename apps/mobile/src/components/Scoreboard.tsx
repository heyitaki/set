import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { numeric, space, typography, useColors } from "../ui";

export type Score = { key: string; label: string; score: number };

/** 0 to 1 and back over 700ms each time `score` rises; drives a score's pop. */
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

/** A name over its score, both in plain text colors so the board keeps the color; the leader's score is bold. */
function Column({ row, leads }: { row: Score; leads: boolean }) {
  const colors = useColors();
  const rise = useRise(row.score);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: 1 + rise.value * 0.25 }] }));
  return (
    <Animated.View style={pop}>
      <Text testID={`score-${row.key}`} style={styles.column}>
        <Text style={[styles.name, { color: colors.secondaryLabel }]}>{row.label}</Text>
        {"\n"}
        <Text
          style={[
            styles.score,
            numeric,
            { color: colors.label, fontWeight: leads ? "700" : "400" },
          ]}
        >
          {row.score}
        </Text>
      </Text>
    </Animated.View>
  );
}

export function Scoreboard({ rows }: { rows: Score[] }) {
  const top = Math.max(...rows.map((r) => r.score));
  return (
    <ScrollView
      testID="scoreboard"
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.row}
    >
      {/* Re-sorts jump without a layout animation: sliding entries pass through each other. */}
      {[...rows]
        .sort((a, b) => b.score - a.score)
        .map((row) => (
          <Column key={row.key} row={row} leads={top > 0 && row.score === top} />
        ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  column: { textAlign: "center" },
  name: { ...typography.caption1, fontWeight: "600" },
  score: { ...typography.title2 },
  row: {
    flexGrow: 1,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: space.xl,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  scroll: { flexGrow: 0 },
});
