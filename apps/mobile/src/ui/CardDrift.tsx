import { useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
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

// w is the card's width; ms is one fall from above the top edge to below the bottom; phase is
// where in its first fall it starts (and rests under Reduce Motion). rot is the starting tilt and
// spin the degrees it turns over one fall; flipAt is the point in the fall where it makes one 3D
// flip, briefly showing its back. Sizes, speeds and phases are staggered by hand so the cards never
// line up into a row or a wave; each fall picks its own column (see `columnAt`).
const FALLERS = [
  { w: 52, ink: 0, ms: 26000, phase: 0.2, rot: -16, spin: 34, flipAt: 0.55 },
  { w: 38, ink: 2, ms: 17000, phase: 0.52, rot: 9, spin: -48, flipAt: null },
  { w: 44, ink: 1, ms: 22000, phase: 0.86, rot: 20, spin: -26, flipAt: 0.15 },
  { w: 40, ink: 1, ms: 20000, phase: 0.1, rot: 12, spin: -30, flipAt: null },
  { w: 58, ink: 2, ms: 29000, phase: 0.4, rot: -8, spin: 22, flipAt: 0.7 },
  { w: 46, ink: 0, ms: 24000, phase: 0.66, rot: -22, spin: 40, flipAt: null },
  { w: 36, ink: 1, ms: 16000, phase: 0.93, rot: -12, spin: 56, flipAt: 0.35 },
] as const satisfies readonly {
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

/** Falls queued per animation; about four days at the fastest card, then the loop restarts. */
const FALLS = 20000;

/**
 * A card's left edge for its `fall`th fall, as a share of the room it has: a hash of the card's
 * seed and the fall, so every fall drops down a fresh column anywhere across the screen. The
 * column only changes between falls, while the card is out of view above or below the screen.
 */
function columnAt(seed: number, fall: number): number {
  "worklet";
  const x = Math.sin(fall * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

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
  const { width, height } = useWindowDimensions();
  // A fresh pattern of columns each time the backdrop mounts.
  const [salt] = useState(() => Math.random() * 1000);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { opacity: colors === DARK ? 0.16 : 0.14 }]}
    >
      {FALLERS.map((f, i) => (
        <FallingCard
          key={i}
          seed={i + salt}
          f={f}
          width={width}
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
  seed,
  f,
  width,
  height,
  moving,
  ink,
  shape,
  cutout,
}: {
  /** Seeds this card's columns. */
  seed: number;
  f: Faller;
  width: number;
  height: number;
  moving: boolean;
  ink: string;
  shape: { vb: string; d: string };
  cutout: string;
}) {
  // Falls so far plus the share of the current one: the whole part picks the column.
  const p = useSharedValue<number>(f.phase);
  useEffect(() => {
    if (!moving) return;
    // A paused card resumes where it stopped.
    const left = FALLS - p.value;
    p.value = withSequence(
      withTiming(FALLS, { duration: f.ms * left, easing: Easing.linear }),
      withTiming(0, { duration: 0 }),
      withRepeat(withTiming(FALLS, { duration: f.ms * FALLS, easing: Easing.linear }), -1),
    );
    return () => cancelAnimation(p);
  }, [moving, f.ms, p]);

  const h = f.w * 1.55;
  // Start and end a full diagonal past the edges so a tilted card is never clipped in view.
  const margin = Math.hypot(f.w, h);
  const style = useAnimatedStyle(() => {
    const fall = Math.floor(p.value);
    const y = p.value - fall;
    let flip = 0;
    if (f.flipAt !== null) {
      const t = Math.min(1, Math.max(0, (y - f.flipAt) / FLIP_SPAN));
      flip = 360 * t * t * (3 - 2 * t);
    }
    return {
      transform: [
        { perspective: 600 },
        // A card may hang a quarter of its width past either edge.
        { translateX: -f.w / 4 + columnAt(seed, fall) * (width - f.w / 2) },
        { translateY: -margin + y * (height + 2 * margin) },
        { rotate: `${f.rot + f.spin * y}deg` },
        { rotateY: `${flip}deg` },
      ],
    };
  });

  const [, , vbW, vbH] = shape.vb.split(" ").map(Number);
  const k = (f.w * 0.76) / vbH;
  return (
    <Animated.View style={[styles.card, { width: f.w, height: h }, style]}>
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
  card: { position: "absolute", top: 0, left: 0 },
  face: { position: "absolute", backfaceVisibility: "hidden" },
  back: { transform: [{ rotateY: "180deg" }] },
});
