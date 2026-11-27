import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet } from "react-native";
import Animated, {
  Easing,
  LinearTransition,
  ReduceMotion,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { type Ink, numeric, radius, space, typography, useAccents, useColors } from "../ui";

type Score = { key: string; label: string; score: number };

function Capsule({ row, ink }: { row: Score; ink: Ink }) {
  const colors = useColors();
  const flashInk = useAccents().fill[ink];
  const reduce = useReducedMotion();
  const previous = useRef(row.score);
  const flash = useSharedValue(0);
  useEffect(() => {
    if (row.score > previous.current) {
      flash.value = 1;
      flash.value = withTiming(0, {
        duration: reduce ? 120 : 700,
        easing: Easing.out(Easing.quad),
        reduceMotion: ReduceMotion.Never,
      });
    }
    previous.current = row.score;
  }, [flash, reduce, row.score]);
  const background = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(flash.value, [0, 1], [colors.fill, flashInk]),
  }));
  const foreground = useAnimatedStyle(() => ({
    color: interpolateColor(flash.value, [0, 1], [colors.label, "#FFFFFF"]),
  }));
  return (
    <Animated.View
      layout={reduce ? undefined : LinearTransition.duration(200)}
      style={[styles.capsule, background]}
    >
      <Animated.Text
        testID={`score-${row.key}`}
        style={[typography.footnote, numeric, styles.label, foreground]}
      >
        {row.label} {row.score}
      </Animated.Text>
    </Animated.View>
  );
}

export function Scoreboard({ rows }: { rows: Score[] }) {
  return (
    <ScrollView
      testID="scoreboard"
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.row}
    >
      {/* Each capsule flashes in its player's or team's lobby ink, fixed by join order. */}
      {rows
        .map((row, i) => ({ ink: (i % 3) as Ink, row }))
        .sort((a, b) => b.row.score - a.row.score)
        .map(({ ink, row }) => (
          <Capsule key={row.key} row={row} ink={ink} />
        ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  capsule: {
    borderRadius: radius.control,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  label: { fontWeight: "600" },
  row: {
    flexGrow: 1,
    flexDirection: "row",
    gap: space.sm,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  scroll: { flexGrow: 0 },
});
