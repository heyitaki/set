import { useIsFocused } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, useWindowDimensions, View, type DimensionValue } from "react-native";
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

// Cards fall down the left and right edges, so they rarely pass under a screen's middle column.
// x is the card's left edge as a share of the screen; ms is one fall from above the top edge to
// below the bottom; phase is where in that fall it starts (and rests under Reduce Motion). rot is
// the starting tilt and spin the degrees it turns over one fall; flipAt is the point in the fall
// where it makes one 3D flip, briefly showing its back. Lanes, sizes, speeds and phases are
// staggered by hand so the cards never line up into a row or a wave.
const FALLERS = [
  { x: "-6%", w: 52, ink: 0, ms: 26000, phase: 0.2, rot: -16, spin: 34, flipAt: 0.55 },
  { x: "2%", w: 38, ink: 2, ms: 17000, phase: 0.52, rot: 9, spin: -48, flipAt: null },
  { x: "-4%", w: 44, ink: 1, ms: 22000, phase: 0.86, rot: 20, spin: -26, flipAt: 0.15 },
  { x: "87%", w: 40, ink: 1, ms: 20000, phase: 0.1, rot: 12, spin: -30, flipAt: null },
  { x: "83%", w: 58, ink: 2, ms: 29000, phase: 0.4, rot: -8, spin: 22, flipAt: 0.7 },
  { x: "88%", w: 46, ink: 0, ms: 24000, phase: 0.66, rot: -22, spin: 40, flipAt: null },
  { x: "85%", w: 36, ink: 1, ms: 16000, phase: 0.93, rot: -12, spin: 56, flipAt: 0.35 },
] as const satisfies readonly {
  x: DimensionValue;
  w: number;
  ink: 0 | 1 | 2;
  ms: number;
  phase: number;
  rot: number;
  spin: number;
  flipAt: number | null;
}[];

type Faller = (typeof FALLERS)[number];

/** Share of a fall one flip takes. */
const FLIP_SPAN = 0.25;

/**
 * Faint cards in the theme's inks falling slowly behind a screen's content, on a loop. The
 * motion is a Reanimated timing loop on the UI thread (no JS work per frame); it is still under
 * Reduce Motion and while another screen covers this one, and iOS stops it in the background.
 */
export function CardDrift() {
  const colors = useColors();
  const theme = themeById(useSettings().theme);
  const reduce = useReducedMotion();
  // A screen under a pushed route stays mounted; its cards hold still until it is back on top.
  const focused = useIsFocused();
  const { height } = useWindowDimensions();

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { opacity: colors === DARK ? 0.22 : 0.24 }]}
    >
      {FALLERS.map((f, i) => (
        <FallingCard
          key={i}
          f={f}
          height={height}
          moving={focused && !reduce}
          ink={theme.colors[f.ink]}
          shape={theme.shapes[i % 3]}
          cutout={colors.groupedBackground}
        />
      ))}
    </View>
  );
}

function FallingCard({
  f,
  height,
  moving,
  ink,
  shape,
  cutout,
}: {
  f: Faller;
  height: number;
  moving: boolean;
  ink: string;
  shape: { vb: string; d: string };
  cutout: string;
}) {
  const p = useSharedValue<number>(f.phase);
  useEffect(() => {
    if (!moving) return;
    const linear = { easing: Easing.linear };
    // Finish the fall in progress, then loop whole falls from the top.
    p.value = withSequence(
      withTiming(1, { duration: f.ms * (1 - p.value), ...linear }),
      withTiming(0, { duration: 0 }),
      withRepeat(withTiming(1, { duration: f.ms, ...linear }), -1),
    );
    return () => cancelAnimation(p);
  }, [moving, f.ms, p]);

  const h = f.w * 1.55;
  // Start and end a full diagonal past the edges so a tilted card is never clipped in view.
  const margin = Math.hypot(f.w, h);
  const style = useAnimatedStyle(() => {
    let flip = 0;
    if (f.flipAt !== null) {
      const t = Math.min(1, Math.max(0, (p.value - f.flipAt) / FLIP_SPAN));
      flip = 360 * t * t * (3 - 2 * t);
    }
    return {
      transform: [
        { perspective: 600 },
        { translateY: -margin + p.value * (height + 2 * margin) },
        { rotate: `${f.rot + f.spin * p.value}deg` },
        { rotateY: `${flip}deg` },
      ],
    };
  });

  const [, , vbW, vbH] = shape.vb.split(" ").map(Number);
  const k = (f.w * 0.76) / vbH;
  return (
    <Animated.View style={[styles.card, { left: f.x, width: f.w, height: h }, style]}>
      {/* The back: plain ink, shown only while a flip has the card turned over. */}
      <Svg width={f.w} height={h} style={[styles.face, styles.back]}>
        <Rect width={f.w} height={h} rx={h * 0.072} fill={ink} />
      </Svg>
      <Svg width={f.w} height={h} style={styles.face}>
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

const styles = StyleSheet.create({
  card: { position: "absolute", top: 0 },
  face: { position: "absolute", backfaceVisibility: "hidden" },
  back: { transform: [{ rotateY: "180deg" }] },
});
