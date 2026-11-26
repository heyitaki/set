import { LOCKOUT_MS } from "@set/core";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { numeric, typography, useAccents, useColors } from "../ui";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const CIRCUMFERENCE = 2 * Math.PI * 33;

/** The blocker ends at the deadline even while its visual layer fades out. */
export function LockoutOverlay({ until, delay = 0 }: { until: number; delay?: number }) {
  const colors = useColors();
  // A miss wears the red ink.
  const miss = useAccents().text[0];
  const [now, setNow] = useState(() => performance.now());
  const progress = useSharedValue(Math.max(0, until - now) / LOCKOUT_MS);
  useEffect(() => {
    const remaining = Math.max(0, until - performance.now());
    progress.value = withTiming(0, {
      duration: remaining,
      easing: Easing.linear,
      reduceMotion: ReduceMotion.Never,
    });
    const interval = setInterval(() => setNow(performance.now()), 100);
    const timer = setTimeout(() => {
      clearInterval(interval);
      setNow(until);
    }, remaining);
    return () => {
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, [progress, until]);
  const arc = useAnimatedProps(() => ({
    strokeDashoffset: CIRCUMFERENCE * (1 - progress.value),
  }));
  const active = now < until;

  return (
    <View pointerEvents={active ? "auto" : "none"} style={styles.overlay}>
      {active && (
        <Animated.View
          testID="lockout-overlay"
          entering={FadeIn.duration(120).delay(delay).reduceMotion(ReduceMotion.Never)}
          exiting={FadeOut.duration(120).reduceMotion(ReduceMotion.Never)}
          style={styles.overlay}
        >
          <View style={styles.ring}>
            <Svg width={72} height={72} style={StyleSheet.absoluteFill}>
              <Circle
                cx={36}
                cy={36}
                r={33}
                fill="none"
                stroke={colors.separator}
                strokeWidth={3}
              />
              <AnimatedCircle
                cx={36}
                cy={36}
                r={33}
                fill="none"
                stroke={miss}
                strokeWidth={3}
                strokeLinecap="round"
                strokeDasharray={[CIRCUMFERENCE, CIRCUMFERENCE]}
                rotation={-90}
                origin="36, 36"
                animatedProps={arc}
              />
            </Svg>
            <Text
              accessibilityLiveRegion="polite"
              style={[typography.title2, numeric, { color: miss }]}
            >
              {Math.ceil((until - now) / 1000)}
            </Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  ring: { width: 72, height: 72, alignItems: "center", justifyContent: "center" },
});
