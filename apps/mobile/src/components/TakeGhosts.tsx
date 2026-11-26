import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import type { Theme } from "../themes";
import { radius, space, typography, useColors } from "../ui";
import { CARD_RATIO, Card } from "./Card";

export type Take = { cards: number[]; n: number; by?: string };
export type TakeSnapshot = {
  n: number;
  own: boolean;
  label?: string;
  slots: { id: number; x: number; y: number; width: number }[];
};

function Ghost({
  slot,
  index,
  own,
  theme,
  colorblind,
}: {
  slot: TakeSnapshot["slots"][number];
  index: number;
  own: boolean;
  theme: Theme;
  colorblind: boolean;
}) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(reduce ? 1 : 0.95);
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (reduce) {
      opacity.value = withTiming(0, { duration: 120, reduceMotion: ReduceMotion.Never });
      return;
    }
    const delay = index * 25;

    // Reanimated's perceptual spring duration is two thirds of its settling time.
    const popDuration = 90;
    scale.value = withDelay(
      delay,
      withSequence(
        withSpring(1.08, { duration: popDuration / 1.5, dampingRatio: 0.7 }),
        withTiming(0.6, { duration: 160, easing: Easing.in(Easing.quad) }),
      ),
    );
    opacity.value = withDelay(
      delay + popDuration,
      withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) }),
    );
  }, [index, opacity, reduce, scale]);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: slot.x,
          top: slot.y,
          borderRadius: slot.width * CARD_RATIO * 0.072,
          boxShadow: own ? `0 0 18px 2px ${theme.selRing}` : undefined,
        },
        style,
      ]}
    >
      <Card
        id={slot.id}
        testID={`take-card-${slot.id}`}
        theme={theme}
        colorblind={colorblind}
        width={slot.width}
        selected
      />
    </Animated.View>
  );
}

function PlayerLabel({ take }: { take: TakeSnapshot }) {
  const colors = useColors();
  const reduce = useReducedMotion();
  const opacity = useSharedValue(1);
  const y = useSharedValue(0);
  useEffect(() => {
    opacity.value = withTiming(0, {
      duration: reduce ? 120 : 600,
      reduceMotion: ReduceMotion.Never,
    });
    if (!reduce) y.value = withTiming(-12, { duration: 600 });
  }, [opacity, reduce, y]);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: y.value }],
  }));
  const slot = take.slots[1] ?? take.slots[0];
  if (!slot) return null;
  return (
    <Animated.Text
      numberOfLines={1}
      style={[
        typography.footnote,
        styles.label,
        {
          left: Math.max(0, slot.x + slot.width / 2 - 60),
          top: Math.max(0, slot.y - 30),
          color: colors.label,
          backgroundColor: colors.fill,
        },
        style,
      ]}
    >
      {take.label}
    </Animated.Text>
  );
}

export function TakeGhosts({
  take,
  theme,
  colorblind,
  onDone,
}: {
  take: TakeSnapshot;
  theme: Theme;
  colorblind: boolean;
  onDone: (n: number) => void;
}) {
  const reduce = useReducedMotion();
  useEffect(() => {
    const timer = setTimeout(() => onDone(take.n), reduce ? 120 : take.own ? 300 : 600);
    return () => clearTimeout(timer);
  }, [onDone, reduce, take.n, take.own]);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      {take.slots.map((slot, index) => (
        <Ghost
          key={slot.id}
          slot={slot}
          index={index}
          own={take.own}
          theme={theme}
          colorblind={colorblind}
        />
      ))}
      {!take.own && !!take.label && <PlayerLabel take={take} />}
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    position: "absolute",
    width: 120,
    textAlign: "center",
    fontWeight: "600",
    borderRadius: radius.control,
    overflow: "hidden",
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
});
