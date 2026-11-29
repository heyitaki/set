import { type ReactNode, useEffect } from "react";
import Animated, {
  Easing,
  FadeIn,
  LinearTransition,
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
  entering?: boolean;
};

// Every card flips in at once and stops dead: no stagger, no spring, so the whole board is
// readable in 200ms. The flip is a flat horizontal scale, not a perspective rotateY: Core
// Animation draws a 3D-rotated card in one depth-sorted space with the rest of the screen, which
// hid each card's far half and every view right of the rightmost card's axis until the flip ended.
const dealIn = () => {
  "worklet";
  return {
    initialValues: { transform: [{ scaleX: 0 }] },
    animations: {
      transform: [{ scaleX: withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) }) }],
    },
  };
};
const fadeIn = FadeIn.duration(120).reduceMotion(ReduceMotion.Never);

export function CardMotion({ children, miss = 0, entering = true }: Props) {
  const reduce = useReducedMotion();
  const shake = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!miss) return;
    if (reduce) {
      opacity.value = 0.35;
      opacity.value = withTiming(1, { duration: 120, reduceMotion: ReduceMotion.Never });
    } else {
      shake.value = withSequence(
        withTiming(-7, { duration: 40 }),
        withTiming(7, { duration: 45 }),
        withTiming(-5, { duration: 45 }),
        withTiming(5, { duration: 45 }),
        withTiming(-2, { duration: 45 }),
        withTiming(0, { duration: 40 }),
      );
    }
  }, [miss, opacity, reduce, shake]);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: shake.value }],
  }));

  return (
    <Animated.View
      entering={entering ? (reduce ? fadeIn : dealIn) : undefined}
      layout={reduce ? undefined : LinearTransition.duration(200)}
    >
      <Animated.View style={style}>{children}</Animated.View>
    </Animated.View>
  );
}
