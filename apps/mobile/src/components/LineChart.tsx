import { useState } from "react";
import { StyleSheet, Text as RNText, View } from "react-native";
import Svg, { Circle, Line, Polyline, Text } from "react-native-svg";
import { formatDate } from "../dates";
import { space, typography, useColors } from "../ui";

const H = 168;
const TOP = 10;
const BOTTOM = 26;
const RIGHT = 10;
const FONT = typography.caption1.fontSize;
// Rough caption1 glyph width, to size the y-axis gutter and keep x labels from colliding.
const CHAR = FONT * 0.62;
// Past this many points, dots crowd the line; only the latest keeps one.
const MAX_DOTS = 24;
const STROKES = [
  { strokeWidth: 2.5 },
  { strokeWidth: 2, strokeOpacity: 0.55, strokeDasharray: "5 4" },
];

/**
 * Evenly spaced ticks covering [lo, hi], three to five of them, at multiples of a step in `steps`
 * (the last one doubles for wider ranges). Never above `max`, nor below 0 for data that isn't.
 */
export function niceTicks(lo: number, hi: number, steps: number[], max = Infinity): number[] {
  const min = lo < 0 ? -Infinity : 0;
  // A flat line sits in the middle of a range around its value.
  if (lo === hi) {
    const pad = Math.abs(lo) / 10;
    lo -= pad;
    hi = Math.min(hi + pad, max);
  }
  const raw = (hi - lo) / 3;
  let step = steps.find((s) => s >= raw) ?? steps.at(-1)!;
  while (step < raw) step *= 2;
  // Counted in steps; the tolerance keeps 0.15 / 0.05 at 3.
  let first = Math.floor(lo / step + 1e-9);
  let last = Math.ceil(hi / step - 1e-9);
  if (last - first < 2 && (last + 1) * step <= max) last++;
  if (last - first < 2 && (first - 1) * step >= min) first--;
  if (last - first < 2) last++;
  // Rounded to the step's precision, so 0.1 * 3 is 0.3.
  return Array.from({ length: last - first + 1 }, (_, i) =>
    Number(((first + i) * step).toPrecision(12)),
  );
}

type Props = {
  /** When each point happened, epoch ms; points sit at their real distance apart. */
  xs: number[];
  /** Up to two series over `xs`; null values are gaps. The first is solid with dots, the second dashed. */
  series: { label?: string; values: (number | null)[] }[];
  /** Y-axis labels, units included ("2:30", "12 sets", "80%"). */
  format: (value: number) => string;
  /** Y-axis tick steps, smallest first. */
  steps: number[];
  /** The highest possible value, such as 1 for a share. */
  max?: number;
  color: string;
  testID?: string;
};

/** A line chart over time: round y ticks with units, local-date x labels, and a legend for two series. */
export function LineChart({ xs, series, format, steps, max, color, testID }: Props) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const ticks = all.length ? niceTicks(Math.min(...all), Math.max(...all), steps, max) : [0, 1];
  const lo = ticks[0];
  const hi = ticks.at(-1)!;
  const left = Math.max(...ticks.map((t) => format(t).length)) * CHAR + space.sm + space.xs;
  const plotW = Math.max(width - left - RIGHT, 1);
  const t0 = Math.min(...xs);
  const t1 = Math.max(...xs);
  const x = (t: number) => (t1 === t0 ? left + plotW / 2 : left + ((t - t0) / (t1 - t0)) * plotW);
  const y = (v: number) => TOP + ((hi - v) / (hi - lo)) * (H - TOP - BOTTOM);

  // Keep the last date, adding the first and centred middle only with room on both sides.
  const mid = (t0 + t1) / 2;
  const [d0, dMid, d1] = [t0, mid, t1].map((t) => formatDate(t));
  const endsFit = (d0 + d1).length * CHAR + 2 * space.md < plotW;
  const midFits = (dMid.length + 2 * Math.max(d0.length, d1.length)) * CHAR + 4 * space.md < plotW;
  const xLabels: { anchor: "start" | "middle" | "end"; text: string; x: number }[] =
    d0 === d1
      ? [{ anchor: "middle", text: d0, x: x(mid) }]
      : [
          ...(endsFit ? [{ anchor: "start" as const, text: d0, x: left }] : []),
          ...(midFits && dMid !== d0 && dMid !== d1
            ? [{ anchor: "middle" as const, text: dMid, x: x(mid) }]
            : []),
          { anchor: "end", text: d1, x: width - RIGHT },
        ];

  const points = (values: (number | null)[]) =>
    values.flatMap((v, i) => (v === null ? [] : [{ cx: x(xs[i]), cy: y(v) }]));
  const path = (values: (number | null)[]) =>
    points(values)
      .map((p) => `${p.cx},${p.cy}`)
      .join(" ");
  const solid = points(series[0]?.values ?? []);
  const dots = solid.length <= MAX_DOTS ? solid : solid.slice(-1);

  return (
    <View testID={testID} style={styles.wrap}>
      <View style={styles.plot} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Svg width={width} height={H}>
            {ticks.map((t) => (
              <Line
                key={t}
                x1={left}
                x2={width - RIGHT}
                y1={y(t)}
                y2={y(t)}
                stroke={colors.separator}
                strokeWidth={StyleSheet.hairlineWidth * 2}
              />
            ))}
            {ticks.map((t) => (
              <Text
                key={t}
                x={left - space.sm}
                y={y(t) + FONT / 3}
                textAnchor="end"
                fill={colors.secondaryLabel}
                fontSize={FONT}
              >
                {format(t)}
              </Text>
            ))}
            {xLabels.map(({ anchor, text, x }) => (
              <Text
                key={anchor}
                x={x}
                y={H - space.xs}
                textAnchor={anchor}
                fill={colors.secondaryLabel}
                fontSize={FONT}
              >
                {text}
              </Text>
            ))}
            {series[1] && (
              <Polyline
                points={path(series[1].values)}
                fill="none"
                stroke={color}
                {...STROKES[1]}
              />
            )}
            <Polyline
              points={path(series[0]?.values ?? [])}
              fill="none"
              stroke={color}
              strokeLinejoin="round"
              {...STROKES[0]}
            />
            {dots.map((p, i) => (
              <Circle key={i} cx={p.cx} cy={p.cy} r={3.5} fill={color} />
            ))}
          </Svg>
        )}
      </View>
      {series.length > 1 && (
        <View style={styles.legend}>
          {series.map((s, k) => (
            <View key={k} style={styles.key}>
              <Svg width={22} height={8}>
                <Line x1={1} x2={21} y1={4} y2={4} stroke={color} {...STROKES[k]} />
              </Svg>
              <RNText
                style={[typography.caption1, { color: colors.secondaryLabel, flexShrink: 1 }]}
              >
                {s.label}
              </RNText>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  key: { flexDirection: "row", alignItems: "center", gap: space.xs, maxWidth: "100%" },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: space.lg, rowGap: space.sm },
  // Holds the chart's height until its width is known, so the page doesn't jump.
  plot: { minHeight: H },
  wrap: { gap: space.sm },
});
