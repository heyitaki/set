import { useIsFocused } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, View, type DimensionValue } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path, Rect } from "react-native-svg";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { DARK, useColors } from "./colors";

// Hand-placed so the cards sit around the edges and rarely under a screen's middle column.
// x/y are the card's top-left as a share of the screen; dx/dy/turn are the drift at the far end.
const FLOATERS = [
  { x: "-5%", y: "17%", w: 52, ink: 0, rot: -16, dx: 18, dy: 26, turn: 7, ms: 23000 },
  { x: "86%", y: "12%", w: 40, ink: 1, rot: 12, dx: -14, dy: 20, turn: -6, ms: 27000 },
  { x: "84%", y: "30%", w: 58, ink: 2, rot: -8, dx: -20, dy: -16, turn: 8, ms: 31000 },
  { x: "-6%", y: "47%", w: 44, ink: 1, rot: 20, dx: 16, dy: -22, turn: -9, ms: 25000 },
  { x: "84%", y: "63%", w: 46, ink: 0, rot: -22, dx: -12, dy: 24, turn: 6, ms: 29000 },
  { x: "10%", y: "79%", w: 50, ink: 2, rot: 9, dx: 20, dy: -18, turn: -7, ms: 33000 },
  { x: "62%", y: "88%", w: 38, ink: 1, rot: -12, dx: -16, dy: -14, turn: 9, ms: 21000 },
] as const satisfies readonly {
  x: DimensionValue;
  y: DimensionValue;
  w: number;
  ink: 0 | 1 | 2;
  rot: number;
  dx: number;
  dy: number;
  turn: number;
  ms: number;
}[];

type Floater = (typeof FLOATERS)[number];

/**
 * Faint cards in the theme's inks drifting behind a screen's content. The motion is a
 * Reanimated timing loop on the UI thread (no JS work per frame); it is still under Reduce Motion
 * and while another screen covers this one.
 */
export function CardDrift() {
  const colors = useColors();
  const theme = themeById(useSettings().theme);
  const reduce = useReducedMotion();
  // A screen under a pushed route stays mounted; its cards hold still until it is back on top.
  const focused = useIsFocused();

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { opacity: colors === DARK ? 0.22 : 0.24 }]}
    >
      {FLOATERS.map((f, i) => (
        <DriftingCard
          key={i}
          f={f}
          moving={focused && !reduce}
          ink={theme.colors[f.ink]}
          shape={theme.shapes[i % 3]}
          cutout={colors.groupedBackground}
        />
      ))}
    </View>
  );
}

function DriftingCard({
  f,
  moving,
  ink,
  shape,
  cutout,
}: {
  f: Floater;
  moving: boolean;
  ink: string;
  shape: { vb: string; d: string };
  cutout: string;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    if (!moving) return;
    const easing = Easing.inOut(Easing.sin);
    // withRepeat reverses between the value it starts from and 1, so resuming mid-swing would
    // narrow the swing for good: glide back to the start first, then loop the full range.
    p.value = withSequence(
      withTiming(0, { duration: f.ms * p.value, easing }),
      withRepeat(withTiming(1, { duration: f.ms, easing }), -1, true),
    );
    return () => cancelAnimation(p);
  }, [moving, f.ms, p]);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: f.dx * p.value },
      { translateY: f.dy * p.value },
      { rotate: `${f.rot + f.turn * p.value}deg` },
    ],
  }));

  const h = f.w * 1.55;
  const [, , vbW, vbH] = shape.vb.split(" ").map(Number);
  const k = (f.w * 0.76) / vbH;
  return (
    <Animated.View style={[styles.card, { left: f.x, top: f.y }, style]}>
      <Svg width={f.w} height={h}>
        <Rect width={f.w} height={h} rx={h * 0.072} fill={ink} />
        <Path
          d={shape.d}
          fill={cutout}
          transform={`translate(${f.w / 2} ${h / 2}) rotate(90) scale(${k}) translate(${-vbW / 2} ${-vbH / 2})`}
        />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ card: { position: "absolute" } });
