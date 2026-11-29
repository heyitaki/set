import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FlipInEasyY,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

type Props = {
  children: ReactNode;
  miss?: number;
  /** A shorter shake (`BRIEF_MISS_MS`), for a drill miss the next round waits on. */
  briefMiss?: boolean;
  entering?: boolean;
  /** Delays the deal-in (ms), so it starts only once whatever sat in this spot has left. */
  delay?: number;
  /** A take's ghost still covers this spot: the card hides until it has gone, then fades in. */
  hidden?: boolean;
};

// [offset pt, ms] swings.
const shakes = {
  full: [
    [-7, 40],
    [7, 45],
    [-5, 45],
    [5, 45],
    [-2, 45],
    [0, 40],
  ],
  brief: [
    [-7, 35],
    [7, 40],
    [-4, 40],
    [0, 35],
  ],
} as const;
export const BRIEF_MISS_MS = shakes.brief.reduce((t, [, ms]) => t + ms, 0);

// Every card flips in at once and stops dead: no stagger, no spring, so the whole board is
// readable in 200ms. Builders are mutable, so each delay gets its own.
const dealIn = (delay: number) =>
  FlipInEasyY.duration(200).easing(Easing.out(Easing.cubic)).delay(delay);
const fadeIn = (delay: number) =>
  FadeIn.duration(120).delay(delay).reduceMotion(ReduceMotion.Never);

export function CardMotion({
  children,
  miss = 0,
  briefMiss = false,
  entering = true,
  delay = 0,
  hidden = false,
}: Props) {
  const reduce = useReducedMotion();
  // Reanimated reads `entering` only at mount.
  const [enter] = useState(() => (entering ? (reduce ? fadeIn : dealIn)(delay) : undefined));
  const shake = useSharedValue(0);
  // A card mounted under a take's ghost starts hidden, so it never shows for a frame.
  const opacity = useSharedValue(hidden ? 0 : 1);
  const wasHidden = useRef(hidden);
  // The Reduce Motion miss flash, kept apart from the hold so a miss cannot show a hidden card.
  const flash = useSharedValue(1);

  useEffect(() => {
    if (!miss) return;
    if (reduce) {
      flash.value = 0.35;
      flash.value = withTiming(1, { duration: 120, reduceMotion: ReduceMotion.Never });
    } else {
      shake.value = withSequence(
        ...shakes[briefMiss ? "brief" : "full"].map(([x, ms]) => withTiming(x, { duration: ms })),
      );
    }
  }, [miss, flash, reduce, shake]);

  // Keyed on `hidden` alone: a later Reduce Motion change must not replay the fade.
  // Shared-value writes reach the UI thread after commit. The plain style hides in the commit's
  // own frame; the shared value carries the fade-in.
  useLayoutEffect(() => {
    if (hidden) opacity.value = 0;
    else if (wasHidden.current)
      opacity.value = withTiming(1, { duration: 120, reduceMotion: ReduceMotion.Never });
    wasHidden.current = hidden;
  }, [hidden, opacity]);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value * flash.value,
    transform: [{ translateX: shake.value }],
  }));

  return (
    // The flip needs a view of its own inside one that is never flattened away. Without it, iOS drew
    // only the left half of each flipping card and nothing right of the rightmost card's axis
    // (buttons, the HUD) until the flip ended, and for the whole of a delayed deal.
    <View collapsable={false} style={hidden ? { opacity: 0 } : undefined}>
      <Animated.View entering={enter}>
        <Animated.View style={style}>{children}</Animated.View>
      </Animated.View>
    </View>
  );
}
