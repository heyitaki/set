import { attrsOf } from "@set/core";
import { useId } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import Svg, { Defs, G, Path, Pattern } from "react-native-svg";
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
          {f === 1 && (
            <Defs>
              <Pattern
                id={`${pid}_${i}`}
                width={st.gap}
                height={st.gap}
                patternUnits="userSpaceOnUse"
              >
                <Path
                  d={st.dir === "h" ? `M0 ${st.gap / 2} H${st.gap}` : `M0 ${st.gap} L${st.gap} 0`}
                  stroke={col}
                  strokeWidth={st.w}
                />
              </Pattern>
            </Defs>
          )}
          <G transform={`translate(${vbH} 0) rotate(90)`}>
            <Path
              testID="card-shape"
              d={shape.d}
              fill={f === 0 ? col : f === 1 ? `url(#${pid}_${i})` : "none"}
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
