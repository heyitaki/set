import { useIsFocused } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  makeMutable,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  type FrameInfo,
} from "react-native-reanimated";
import Svg, { Path, Rect } from "react-native-svg";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { DARK, useColors } from "./colors";

// In the order they enter, one every EVERY ms. w is the card's width; ms is one fall from just above
// the top edge to just below the bottom. rot is the starting tilt and spin the degrees it turns over
// one fall; flipAt is the point in the fall where it makes one 3D flip, briefly showing its back.
// Slow and fast cards are ordered so the number on screen stays level (card-drift.test.ts).
export const FALLERS = [
  { w: 46, ink: 0, ms: 24000, rot: -22, spin: 40, flipAt: null },
  { w: 38, ink: 2, ms: 17000, rot: 9, spin: -48, flipAt: null },
  { w: 40, ink: 1, ms: 20000, rot: 12, spin: -30, flipAt: null },
  { w: 48, ink: 2, ms: 23000, rot: -14, spin: 28, flipAt: 0.45 },
  { w: 52, ink: 0, ms: 26000, rot: -16, spin: 34, flipAt: 0.55 },
  { w: 42, ink: 1, ms: 19000, rot: 16, spin: -42, flipAt: null },
  { w: 58, ink: 2, ms: 29000, rot: -8, spin: 22, flipAt: 0.7 },
  { w: 44, ink: 0, ms: 22000, rot: 20, spin: -26, flipAt: 0.15 },
  { w: 36, ink: 1, ms: 16000, rot: -12, spin: 56, flipAt: 0.35 },
] as const satisfies readonly {
  w: number;
  ink: 0 | 1 | 2;
  ms: number;
  rot: number;
  spin: number;
  flipAt: number | null;
}[];

/** A card's height over its width. */
export const RATIO = 1.55;

/** Time between one card entering and the next. */
export const EVERY = 3300;

/** Each card falls once per cycle, which is longer than the slowest fall. */
const CYCLE = FALLERS.length * EVERY;

// One clock for every backdrop, so a pushed screen shows the same cards in the same places as the
// one under it, and a return to the app picks up where it stopped. The random start gives each
// launch its own columns with the flow already under way.
const clock = makeMutable(Math.random() * 300 * CYCLE);
const lastFrame = makeMutable(0);

/** The most one frame may move the clock, so cards do not jump by the time they spent stopped. */
const MAX_FRAME = 100;

/** Safe to run twice in a frame, as two screens may while one replaces the other. */
function tick({ timestamp }: FrameInfo) {
  "worklet";
  const step = timestamp - lastFrame.value;
  lastFrame.value = timestamp;
  if (step > 0) clock.value += Math.min(step, MAX_FRAME);
}

/**
 * Card `i`'s left edge for its `fall`th fall, as a share of the room it has. Golden-ratio steps plus
 * a hash land anywhere across the screen but keep one card apart from the one that entered before it.
 * The column only changes between falls, while the card is out of view.
 */
function columnAt(i: number, fall: number): number {
  "worklet";
  const hash = Math.sin(fall * 12.9898 + i * 78.233) * 43758.5453;
  const x = (fall * FALLERS.length + i) * 0.618034 + (hash - Math.floor(hash)) / 4;
  return x - Math.floor(x);
}

/** Card `i` at `time`: how far through its fall it is (0 to 1), its column and its top edge. */
export function fallAt(i: number, time: number, height: number) {
  "worklet";
  const { w, ms } = FALLERS[i];
  const t = time - i * EVERY;
  const fall = Math.floor(t / CYCLE);
  const y = Math.min(1, (t - fall * CYCLE) / ms);
  // Half the diagonal is as far as a tilted card reaches from its center.
  const h = w * RATIO;
  const reach = Math.hypot(w, h) / 2;
  return { y, column: columnAt(i, fall), top: -reach - h / 2 + y * (height + 2 * reach) };
}

/** Share of a fall one flip takes. */
const FLIP_SPAN = 0.25;

/**
 * Faint cards in the theme's inks falling slowly behind a screen's content, on a loop. The motion
 * runs on the UI thread (no JS work per frame); it is still under Reduce Motion and while no screen
 * with a backdrop is on top, as in a game.
 */
export function CardDrift() {
  const colors = useColors();
  const theme = themeById(useSettings().theme);
  const reduce = useReducedMotion();
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const moving = focused && !reduce;

  const frames = useFrameCallback(tick, false);
  useEffect(() => frames.setActive(moving), [moving, frames]);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // The screen's bottom edge is the window's, but its top may be under a header: hang the whole
      // window's height from the bottom so cards fall behind the header, whose bar is clear. Below
      // iOS 26 the screen's own background stops at the header too, hence the fill.
      style={[styles.window, { height, backgroundColor: colors.groupedBackground }]}
    >
      <View style={[StyleSheet.absoluteFill, { opacity: colors === DARK ? 0.16 : 0.14 }]}>
        {FALLERS.map((f, i) => (
          <FallingCard
            key={i}
            i={i}
            width={width}
            height={height}
            still={reduce}
            ink={theme.colors[f.ink]}
            shape={theme.shapes[i % 3]}
            cutout={colors.groupedBackground}
          />
        ))}
      </View>
    </View>
  );
}

function FallingCard({
  i,
  width,
  height,
  still,
  ink,
  shape,
  cutout,
}: {
  i: number;
  width: number;
  height: number;
  /** Never to move, so a flip must not rest halfway. */
  still: boolean;
  ink: string;
  shape: { vb: string; d: string };
  cutout: string;
}) {
  const f = FALLERS[i];
  const h = f.w * RATIO;
  const style = useAnimatedStyle(() => {
    const { y, column, top } = fallAt(i, clock.value, height);
    let flip = 0;
    if (f.flipAt !== null && !still) {
      const t = Math.min(1, Math.max(0, (y - f.flipAt) / FLIP_SPAN));
      flip = 360 * t * t * (3 - 2 * t);
    }
    return {
      transform: [
        // A card may hang a quarter of its width past either edge.
        { translateX: -f.w / 4 + column * (width - f.w / 2) },
        { translateY: top },
        // After the moves: ahead of them, a flip stretches with the card's distance from the corner.
        { perspective: 600 },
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
  window: { position: "absolute", bottom: 0, left: 0, right: 0, overflow: "hidden" },
  card: { position: "absolute", top: 0, left: 0 },
  face: { position: "absolute", backfaceVisibility: "hidden" },
  back: { transform: [{ rotateY: "180deg" }] },
});
