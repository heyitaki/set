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
import { scheduleOnRN } from "react-native-worklets";
import type { Theme } from "../themes";
import { radius, space, typography, useColors } from "../ui";
import { CARD_RATIO, Card } from "./Card";

export type Take = { cards: number[]; n: number; by?: string };
export type Rect = { x: number; y: number; width: number };
export type TakeSnapshot = {
  n: number;
  own: boolean;
  label?: string;
  slots: (Rect & { id: number })[];
  /** Slots a newer take's ghost landed on: they drop out for good, so two ghosts never share a spot. */
  covered: number[];
  /** Slots whose ghost has faded out. */
  left: number[];
};

const SWELL = 1.04;
const POP_MS = 60;
const STAGGER_MS = 25;
const FADE_MS = 140;
const REDUCED_FADE_MS = 120;

/** The most a ghost at `r` covers: it swells about its center before it shrinks. */
export function ghostReach(r: Rect): Rect {
  const pad = (r.width * (SWELL - 1)) / 2;
  return { x: r.x - pad, y: r.y - pad * CARD_RATIO, width: r.width + 2 * pad };
}

function Ghost({
  n,
  slot,
  index,
  own,
  theme,
  onLeft,
}: {
  n: number;
  slot: TakeSnapshot["slots"][number];
  index: number;
  own: boolean;
  theme: Theme;
  onLeft: (n: number, id: number) => void;
}) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  useEffect(() => {
    // Reported from the UI thread when the fade really ends (or is cut short), since the card
    // beneath waits on it: a ghost's first frame can lag its JS start by its native mount.
    const left = () => {
      "worklet";
      scheduleOnRN(onLeft, n, slot.id);
    };
    if (reduce) {
      opacity.value = withTiming(
        0,
        { duration: REDUCED_FADE_MS, reduceMotion: ReduceMotion.Never },
        left,
      );
      return;
    }
    const delay = index * STAGGER_MS;
    scale.value = withDelay(
      delay,
      withSequence(
        // Reanimated's perceptual spring duration is two thirds of its settling time.
        withSpring(SWELL, { duration: POP_MS / 1.5, dampingRatio: 0.7 }),
        withTiming(0.6, { duration: FADE_MS, easing: Easing.in(Easing.quad) }),
      ),
    );
    opacity.value = withDelay(
      delay + POP_MS,
      withTiming(0, { duration: FADE_MS, easing: Easing.in(Easing.quad) }, left),
    );
  }, [index, n, onLeft, opacity, reduce, scale, slot.id]);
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
          // selRing at 50% alpha: a soft halo, not a flare.
          boxShadow: own ? `0 0 8px 0px ${theme.selRing}80` : undefined,
        },
        style,
      ]}
    >
      <Card
        id={slot.id}
        testID={`take-card-${slot.id}`}
        theme={theme}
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
  onLeft,
  onDone,
}: {
  take: TakeSnapshot;
  theme: Theme;
  onLeft: (n: number, id: number) => void;
  onDone: (n: number) => void;
}) {
  const reduce = useReducedMotion();
  useEffect(() => {
    const timer = setTimeout(() => onDone(take.n), reduce ? REDUCED_FADE_MS : take.own ? 260 : 600);
    return () => clearTimeout(timer);
  }, [onDone, reduce, take.n, take.own]);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      {take.slots.map((slot, index) =>
        take.covered.includes(slot.id) ? null : (
          <Ghost
            key={slot.id}
            n={take.n}
            slot={slot}
            index={index}
            own={take.own}
            theme={theme}
            onLeft={onLeft}
          />
        ),
      )}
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
