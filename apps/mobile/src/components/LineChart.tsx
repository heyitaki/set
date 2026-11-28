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
const STEPS = [1, 2, 5];

/** Evenly spaced round values covering [lo, hi]: about four, at a multiple of a step in `steps` (or 1-2-5 x 10^k). */
export function niceTicks(lo: number, hi: number, steps?: number[]): number[] {
  const raw = (hi - lo) / 3 || Math.abs(hi) / 4 || 1;
  let step: number;
  if (steps) step = steps.find((s) => s >= raw) ?? steps.at(-1)!;
  else {
    const mag = 10 ** Math.floor(Math.log10(raw));
    step = (STEPS.find((s) => s * mag >= raw) ?? 10) * mag;
  }
  let first = Math.floor(lo / step) * step;
  let last = Math.ceil(hi / step) * step;
  if (first === last) {
    first -= step;
    last += step;
  }
  const out = [];
  // Rounded to the step's precision, so 0.1 * 3 is 0.3.
  for (let v = first; v <= last + step / 2; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

type Props = {
  /** When each point happened, epoch ms; points sit at their real distance apart. */
  xs: number[];
  /** Up to two series over `xs`; null values are gaps. The first is solid with dots, the second dashed. */
  series: { label?: string; values: (number | null)[] }[];
  /** Y-axis labels, units included ("2:30", "12 sets", "80%"). */
  format: (value: number) => string;
  /** Allowed y-axis tick steps, smallest first; defaults to 1-2-5 steps. */
  steps?: number[];
  color: string;
  testID?: string;
};

/** A line chart over time: round y ticks with units, local-date x labels, and a legend for two series. */
export function LineChart({ xs, series, format, steps, color, testID }: Props) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const ticks = all.length ? niceTicks(Math.min(...all), Math.max(...all), steps) : [0, 1];
  const lo = ticks[0];
  const hi = ticks.at(-1)!;
  const left = Math.max(...ticks.map((t) => format(t).length)) * CHAR + space.sm + space.xs;
  const plotW = Math.max(width - left - RIGHT, 1);
  const t0 = Math.min(...xs);
  const t1 = Math.max(...xs);
  const x = (t: number) => (t1 === t0 ? left + plotW / 2 : left + ((t - t0) / (t1 - t0)) * plotW);
  const y = (v: number) => TOP + ((hi - v) / (hi - lo)) * (H - TOP - BOTTOM);

  // First and last dates, plus the middle one when all three fit without touching.
  const labelW = (t: number) => formatDate(t).length * CHAR;
  const xLabels: { anchor: "start" | "middle" | "end"; t: number }[] =
    t1 === t0
      ? [{ anchor: "middle", t: t0 }]
      : [
          { anchor: "start", t: t0 },
          ...(labelW(t0) + labelW((t0 + t1) / 2) + labelW(t1) + 4 * space.md < plotW
            ? [{ anchor: "middle" as const, t: (t0 + t1) / 2 }]
            : []),
          { anchor: "end", t: t1 },
        ];

  const points = (values: (number | null)[]) =>
    values.flatMap((v, i) => (v === null ? [] : [{ cx: x(xs[i]), cy: y(v) }]));
  const solid = points(series[0]?.values ?? []);
  const dots = solid.length <= MAX_DOTS ? solid : solid.slice(-1);

  return (
    <View testID={testID} style={styles.wrap}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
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
            {xLabels.map(({ anchor, t }) => (
              <Text
                key={anchor}
                x={anchor === "start" ? left : anchor === "end" ? width - RIGHT : x(t)}
                y={H - space.xs}
                textAnchor={anchor}
                fill={colors.secondaryLabel}
                fontSize={FONT}
              >
                {formatDate(t)}
              </Text>
            ))}
            {series[1] && (
              <Polyline
                points={points(series[1].values)
                  .map((p) => `${p.cx},${p.cy}`)
                  .join(" ")}
                fill="none"
                stroke={color}
                strokeOpacity={0.55}
                strokeWidth={2}
                strokeDasharray="5 4"
              />
            )}
            <Polyline
              points={solid.map((p) => `${p.cx},${p.cy}`).join(" ")}
              fill="none"
              stroke={color}
              strokeWidth={2.5}
              strokeLinejoin="round"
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
                <Line
                  x1={1}
                  x2={21}
                  y1={4}
                  y2={4}
                  stroke={color}
                  strokeWidth={k === 0 ? 2.5 : 2}
                  strokeOpacity={k === 0 ? 1 : 0.55}
                  strokeDasharray={k === 0 ? undefined : "5 4"}
                />
              </Svg>
              <RNText style={[typography.caption1, { color: colors.secondaryLabel }]}>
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
  key: { flexDirection: "row", alignItems: "center", gap: space.xs },
  legend: { flexDirection: "row", gap: space.lg },
  wrap: { gap: space.sm },
});
