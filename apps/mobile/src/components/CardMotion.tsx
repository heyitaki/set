import { type ReactNode, useEffect, useState } from "react";
import Animated, {
  FadeIn,
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

type Props = {
  children: ReactNode;
  selected?: boolean;
  miss?: number;
  delay?: number;
  entering?: boolean;
};

export function CardMotion({
  children,
  selected = false,
  miss = 0,
  delay = 0,
  entering = true,
}: Props) {
  const reduce = useReducedMotion();
  const [entryDelay] = useState(delay);
  const shake = useSharedValue(0);
  const opacity = useSharedValue(1);
  const selectionDim = useSharedValue(1);
  const selectionScale = useSharedValue(1);
  useEffect(() => {
    selectionDim.value = reduce
      ? withTiming(selected ? 0.85 : 1, { duration: 120, reduceMotion: ReduceMotion.Never })
      : 1;
    selectionScale.value = reduce
      ? 1
      : withSpring(selected ? 0.95 : 1, { damping: 18, stiffness: 420 });
  }, [reduce, selected, selectionDim, selectionScale]);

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
    opacity: opacity.value * selectionDim.value,
    transform: [{ scale: selectionScale.value }, { translateX: shake.value }],
  }));
  const dealIn = () => {
    "worklet";
    return {
      initialValues: { opacity: 0, transform: [{ scale: 0.88 }, { translateY: 6 }] },
      animations: {
        opacity: withDelay(entryDelay, withTiming(1, { duration: 160 })),
        transform: [
          { scale: withDelay(entryDelay, withSpring(1, { damping: 18, stiffness: 300 })) },
          { translateY: withDelay(entryDelay, withSpring(0, { damping: 18, stiffness: 300 })) },
        ],
      },
    };
  };

  return (
    <Animated.View
      entering={
        entering
          ? reduce
            ? FadeIn.duration(120).reduceMotion(ReduceMotion.Never)
            : dealIn
          : undefined
      }
      layout={reduce ? undefined : LinearTransition.duration(200)}
    >
      <Animated.View style={style}>{children}</Animated.View>
    </Animated.View>
  );
}
