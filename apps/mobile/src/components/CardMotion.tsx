import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { scheduleOnRN } from "react-native-worklets";

type Props = {
  children: ReactNode;
  miss?: number;
  reveal?: boolean;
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

export function CardMotion({ entering = true, delay = 0, hidden = false, reveal, ...face }: Props) {
  const reduce = useReducedMotion();
  // Reanimated reads `entering` only at mount.
  const [enter] = useState(() => (entering ? (reduce ? fadeIn : dealIn)(delay) : undefined));

  // Reset only an interrupted fade. A late completion belongs to its own hold.
  const hold = useRef({ key: 0, pending: hidden });
  const current = hold.current;
  const interrupt = !hidden && reveal && current.pending;
  const key = current.key + (interrupt ? 1 : 0);
  useLayoutEffect(() => {
    if (hidden || interrupt) hold.current = { key, pending: hidden };
  }, [hidden, interrupt, key]);
  const shown = useCallback(() => {
    current.pending = false;
  }, [current]);

  // The flip needs its own non-flattened parent or iOS clips the right half of the board.
  return (
    <View collapsable={false} style={hidden ? { opacity: 0 } : undefined}>
      <Animated.View entering={enter}>
        <FaceMotion key={key} {...face} hidden={hidden} reduce={reduce} onShown={shown} />
      </Animated.View>
    </View>
  );
}

function FaceMotion({
  children,
  miss = 0,
  briefMiss = false,
  hidden = false,
  reduce,
  onShown,
}: Pick<Props, "children" | "miss" | "briefMiss" | "hidden"> & {
  reduce: boolean;
  onShown: () => void;
}) {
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

  // The plain style hides the card in the commit itself. The shared value carries the fade-in.
  useLayoutEffect(() => {
    if (hidden) opacity.value = 0;
    else if (wasHidden.current)
      opacity.value = withTiming(1, { duration: 120, reduceMotion: ReduceMotion.Never }, (done) => {
        if (done) scheduleOnRN(onShown);
      });
    wasHidden.current = hidden;
  }, [hidden, opacity, onShown]);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value * flash.value,
    transform: [{ translateX: shake.value }],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
}
