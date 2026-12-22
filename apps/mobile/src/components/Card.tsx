import { attrsOf } from "@set/core";
import { type ComponentProps, useId, useRef } from "react";
import { type GestureResponderEvent, type NativeTouchEvent, StyleSheet, View } from "react-native";
import Svg, { Defs, G, Mask, Path } from "react-native-svg";
import type { Theme } from "../themes";
import { CLASSIC_SHAPE_NAMES } from "../themes/shapes";
import { CardMotion } from "./CardMotion";

export const CARD_RATIO = 1.55;
const FILL_NAMES = ["solid", "striped", "empty"];
/** The gap the game and drill boards leave between cards. */
export const CARD_GAP = 10;
/**
 * A landing finger's contact can drop and come straight back, which reaches JS as a second touch
 * start. Inside this window it is still the first press: nobody taps the same card, or answers
 * the next drill round, on purpose this soon.
 */
export const REPRESS_MS = 80;

export type BoardContacts = {
  recent: {
    id: number;
    t: number;
    x: number;
    y: number;
    finger: NativeTouchEvent["identifier"] | null;
    target: NativeTouchEvent["target"];
    moved: boolean;
    transferred: boolean;
  }[];
  moving: Set<number>;
};

type Props = {
  disabled?: boolean;
  contacts?: BoardContacts;
  id: number;
  theme: Theme;
  /** Card width in points; height is `width * CARD_RATIO` (portrait). */
  width: number;
  selected?: boolean;
  motion?: Pick<ComponentProps<typeof CardMotion>, "entering" | "hidden" | "miss" | "reveal">;
  /** Fires on touch-down; returns false when the game ignored the tap. */
  onPressIn?: () => boolean | void;
  /** Defaults to `card-<id>`, which e2e flows tap; set it for display-only copies. */
  testID?: string;
};

/** One card drawn from theme data, mirroring card-themes.html's cardSVG(). */
export function Card({
  id,
  theme,
  width,
  selected,
  motion,
  onPressIn,
  testID,
  disabled,
  contacts,
}: Props) {
  const [n, s, c, f] = attrsOf(id);
  const col = theme.colors[c];
  const shape = theme.shapes[s];
  const [, , vbW, vbH] = shape.vb.split(" ").map(Number);
  // Theme sizes are relative to the card's long side; shapes are drawn upright
  // (50x100) and rotated to lie flat on the portrait card.
  const long = width * CARD_RATIO;
  const symbolH = (long * parseFloat(theme.w)) / 100;
  const st = theme.stripe;
  const pid = `stripe${useId()}`;
  const stripes = f === 1 ? stripeLines(st, vbW, vbH) : "";
  const lastPress = useRef(-Infinity);
  const activate = disabled ? undefined : onPressIn;
  const touchStart =
    onPressIn &&
    ((e: GestureResponderEvent) => {
      // Fabric copies the first changed finger onto every event, even for a different card.
      const event: NativeTouchEvent & { targetTouches?: NativeTouchEvent[] } = e.nativeEvent;
      const changed = event.changedTouches?.filter((touch) =>
        event.targetTouches?.some((target) => target.identifier === touch.identifier),
      );
      const fingers = changed?.length ? changed : [event];
      const t = fingers[0].timestamp;

      if (contacts) {
        let fresh = false;
        contacts.recent = contacts.recent.filter((p) => t - p.t < REPRESS_MS);

        // iOS can reuse a lifted finger's identifier in the very next group of starts.
        for (const p of contacts.recent) {
          if (event.changedTouches?.some((f) => f.identifier === p.finger && f.timestamp !== p.t))
            p.finger = null;
        }
        for (const { identifier: finger, target, timestamp, pageX: x, pageY: y } of fingers) {
          const transferred = contacts.recent.some((p) => {
            if (!p.transferred && (!p.moved || p.id === id)) return false;
            if (
              p.finger !== finger &&
              event.touches?.some((f) => f.identifier === p.finger && f.target === p.target)
            )
              return false;
            return Math.hypot(x - p.x, y - p.y) <= CARD_GAP / 2;
          });
          if (!transferred) fresh = true;

          // Even an ignored press can flicker onto a replacement after the board changes.
          contacts.recent.push({
            id,
            t: timestamp,
            x,
            y,
            finger,
            target,
            moved: contacts.moving.has(id),
            transferred,
          });
        }

        // A returning contact guards its point, not the rest of the new card.
        if (!fresh) return;
      }

      // Flicker extends the window. A rejected press must still allow an immediate retry.
      const repeated = t - lastPress.current < REPRESS_MS;
      if (activate && (repeated || activate() !== false)) lastPress.current = t;
    });
  const label = `${n + 1} ${FILL_NAMES[f]} ${theme.names[c].toLowerCase()} ${CLASSIC_SHAPE_NAMES[s]}${n ? "s" : ""}`;

  // Raw starts reach each touched card even when several fingers land in one frame.
  const target = {
    testID: testID ?? `card-${id}`,
    accessibilityRole: "button" as const,
    accessibilityLabel: label,
    accessible: true,
    accessibilityState: { selected: !!selected, disabled: !activate },
    hitSlop: CARD_GAP / 2,
    onTouchStart: touchStart,
    onAccessibilityTap: activate,
  };

  // iOS skips transparent views and their children. Keep the board button outside the fade.
  const interactiveBoardCard = motion && onPressIn;
  const face = (
    <View
      {...(!interactiveBoardCard && target)}
      style={[
        styles.card,
        {
          width,
          height: long,
          gap: long * 0.04,
          borderRadius: long * 0.072,
          backgroundColor: theme.card,
          boxShadow: selected
            ? `0 0 0 3px ${theme.selRing}, ${theme.cardShadow}`
            : theme.cardShadow,
        },
      ]}
    >
      {Array.from({ length: n + 1 }, (_, i) => (
        <Svg
          key={i}
          testID="card-symbol"
          width={(symbolH * vbH) / vbW}
          height={symbolH}
          viewBox={`0 0 ${vbH} ${vbW}`}
        >
          <G transform={`translate(${vbH} 0) rotate(90)`}>
            {f === 1 && (
              <>
                {/* Stripes are drawn in the shape's own frame and masked to the shape; the
                    outline drawn after covers their ends. */}
                <Defs>
                  <Mask
                    id={`${pid}_${i}`}
                    maskUnits="userSpaceOnUse"
                    x={0}
                    y={0}
                    width={vbW}
                    height={vbH}
                  >
                    <Path d={shape.d} fill="white" />
                  </Mask>
                </Defs>
                <Path
                  testID="card-stripes"
                  d={stripes}
                  stroke={col}
                  strokeWidth={st.w}
                  mask={`url(#${pid}_${i})`}
                />
              </>
            )}
            <Path
              testID="card-shape"
              d={shape.d}
              fill={f === 0 ? col : "none"}
              stroke={col}
              strokeWidth={theme.stroke}
              strokeLinejoin="round"
            />
          </G>
        </Svg>
      ))}
    </View>
  );
  if (!motion) return face;
  return (
    <View {...(interactiveBoardCard && target)}>
      <CardMotion {...motion}>{face}</CardMotion>
    </View>
  );
}

/**
 * Stripe lines across the upright shape's short axis, so they stand vertical once the shape lies
 * flat on the card (or diagonals for "d"), spaced from the middle so the set sits symmetrically.
 * Explicit lines rather than a <Pattern>: react-native-svg lays a userSpaceOnUse pattern out
 * ignoring the symbol's rotation.
 */
function stripeLines(st: Theme["stripe"], vbW: number, vbH: number): string {
  const rise = st.dir === "d" ? vbW : 0;
  let d = "";
  for (let y = (vbH / 2) % st.gap; y < vbH + rise; y += st.gap) d += `M0 ${y} L${vbW} ${y - rise}`;
  return d;
}

const styles = StyleSheet.create({
  card: { alignItems: "center", justifyContent: "center" },
});
