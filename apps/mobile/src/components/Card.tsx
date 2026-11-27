import { attrsOf } from "@set/core";
import { useId } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import Svg, { Defs, G, Mask, Path } from "react-native-svg";
import type { Theme } from "../themes";
import { CLASSIC_SHAPE_NAMES } from "../themes/shapes";

export const CARD_RATIO = 1.55;
const FILL_NAMES = ["solid", "striped", "empty"];

type Props = {
  id: number;
  theme: Theme;
  colorblind: boolean;
  /** Card width in points; height is `width * CARD_RATIO` (portrait). */
  width: number;
  selected?: boolean;
  onPressIn?: () => void;
  /** Defaults to `card-<id>`, which e2e flows tap; set it for display-only copies. */
  testID?: string;
};

/** One card drawn from theme data, mirroring card-themes.html's cardSVG(). */
export function Card({ id, theme, colorblind, width, selected, onPressIn, testID }: Props) {
  const [n, s, c, f] = attrsOf(id);
  const col = (colorblind ? theme.cb : theme.colors)[c];
  const shape = theme.shapes[s];
  const [, , vbW, vbH] = shape.vb.split(" ").map(Number);
  // Theme sizes are relative to the card's long side; shapes are drawn upright
  // (50x100) and rotated to lie flat on the portrait card.
  const long = width * CARD_RATIO;
  const symbolH = (long * parseFloat(theme.w)) / 100;
  const st = theme.stripe;
  const pid = `stripe${useId()}`;
  const stripes = f === 1 ? stripeLines(st, vbW, vbH) : "";
  const label = `${n + 1} ${FILL_NAMES[f]} ${theme.names[c].toLowerCase()} ${CLASSIC_SHAPE_NAMES[s]}${n ? "s" : ""}`;

  return (
    <Pressable
      testID={testID ?? `card-${id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      disabled={!onPressIn}
      onPressIn={onPressIn}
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
      {colorblind && (
        <Text testID="card-mark" style={[styles.mark, { color: col }]}>
          {theme.cbNames[c]}
        </Text>
      )}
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
                {/* Stripes are drawn in the shape's own frame and masked to the shape inset by
                    the outline plus a clear band, so no stripe touches or thickens the outline. */}
                <Defs>
                  <Mask
                    id={`${pid}_${i}`}
                    maskUnits="userSpaceOnUse"
                    x={0}
                    y={0}
                    width={vbW}
                    height={vbH}
                  >
                    <Path
                      d={shape.d}
                      fill="white"
                      stroke="black"
                      strokeWidth={theme.stroke + 2 * st.w * STRIPE_CLEAR}
                      strokeLinejoin="round"
                    />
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
    </Pressable>
  );
}

/** Clear band between the outline's inner edge and the stripes, in stripe widths. */
const STRIPE_CLEAR = 1.2;

/**
 * Stripe lines across the upright shape's short axis (or diagonals for "d"), spaced from the
 * middle so the set sits symmetrically. Explicit lines rather than a <Pattern>: react-native-svg
 * lays a userSpaceOnUse pattern out ignoring the symbol's rotation, which turned the stripes
 * lengthwise.
 */
function stripeLines(st: Theme["stripe"], vbW: number, vbH: number): string {
  const rise = st.dir === "d" ? vbW : 0;
  let d = "";
  for (let y = (vbH / 2) % st.gap; y < vbH + rise; y += st.gap) d += `M0 ${y} L${vbW} ${y - rise}`;
  return d;
}

const styles = StyleSheet.create({
  card: { alignItems: "center", justifyContent: "center" },
  mark: {
    position: "absolute",
    top: 3,
    left: 6,
    fontSize: 10,
    lineHeight: 10,
    fontWeight: "700",
    opacity: 0.85,
  },
});
