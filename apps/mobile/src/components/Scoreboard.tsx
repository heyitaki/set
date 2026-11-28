import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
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

type Score = { key: string; label: string; score: number };

/**
 * A score's style as it rises: scaled up 25% and settling over 700ms, or under Reduce Motion
 * fading up from 35% over 120ms. Reanimated's own handling is off so that fade still runs.
 */
function useRisenStyle(score: number) {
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
  return useAnimatedStyle(() =>
    reduce ? { opacity: 1 - rise.value * 0.65 } : { transform: [{ scale: 1 + rise.value * 0.25 }] },
  );
}

/** A name over its score, both in plain text colors so the cards keep the color; leaders' scores are bold. */
function Column({ row, leads }: { row: Score; leads: boolean }) {
  const colors = useColors();
  const risen = useRisenStyle(row.score);
  return (
    <View
      accessible
      accessibilityLabel={`${row.label} ${row.score}`}
      testID={`score-${row.key}`}
      style={styles.column}
    >
      <Text maxFontSizeMultiplier={1.3} style={[styles.name, { color: colors.hudSecondaryLabel }]}>
        {row.label}
      </Text>
      <Animated.Text
        maxFontSizeMultiplier={1.3}
        style={[
          typography.title2,
          numeric,
          { color: colors.label, fontWeight: leads ? "700" : "400" },
          risen,
        ]}
      >
        {row.score}
      </Animated.Text>
    </View>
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
  column: { alignItems: "center" },
  name: { ...typography.caption1, fontWeight: "600" },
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
