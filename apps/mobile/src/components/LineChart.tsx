import { StyleSheet } from "react-native";
import Svg, { Line, Polyline, Text } from "react-native-svg";
import { space, typography, useColors } from "../ui";

const W = 300;
const H = 100;
const PAD = space.lg;
const LEFT = 64;

type Props = {
  /** Up to two series over the same x positions; null values are gaps. */
  series: { dashed?: boolean; values: (number | null)[] }[];
  format?: (value: number) => string;
  /** Line color; one hue for every series, told apart by dash. Defaults to the label color. */
  color?: string;
  testID?: string;
};

/** A minimal line chart: points spaced evenly in order, y scaled to the series' range. */
export function LineChart({ series, testID, color, format = String }: Props) {
  const colors = useColors();
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const lo = all.length ? Math.min(...all) : 0;
  const hi = all.length ? Math.max(...all) : 0;
  const span = hi - lo || 1;
  const n = Math.max(...series.map((s) => s.values.length));
  const x = (i: number) =>
    n === 1 ? (LEFT + W - PAD) / 2 : LEFT + (i * (W - LEFT - PAD)) / (n - 1);
  const y = (v: number) => H - PAD - ((v - lo) * (H - 2 * PAD)) / span;
  return (
    <Svg testID={testID} width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      {[PAD, H / 2, H - PAD].map((position) => (
        <Line
          key={position}
          x1={LEFT}
          x2={W - PAD}
          y1={position}
          y2={position}
          stroke={colors.separator}
          strokeWidth={StyleSheet.hairlineWidth}
        />
      ))}
      <Line
        x1={LEFT}
        x2={LEFT}
        y1={PAD}
        y2={H - PAD}
        stroke={colors.separator}
        strokeWidth={StyleSheet.hairlineWidth}
      />
      {all.length > 0 &&
        (lo === hi ? [lo] : [lo, hi]).map((value) => (
          <Text
            key={value}
            x={LEFT - space.sm}
            y={y(value) + space.xs}
            textAnchor="end"
            fill={colors.secondaryLabel}
            fontSize={typography.caption1.fontSize}
            fontWeight={typography.caption1.fontWeight}
          >
            {format(value)}
          </Text>
        ))}
      {series.map((s, k) => (
        <Polyline
          key={k}
          points={s.values
            .map((v, i) => (v === null ? null : `${x(i)},${y(v)}`))
            .filter(Boolean)
            .join(" ")}
          fill="none"
          stroke={color ?? colors.label}
          strokeWidth={2}
          strokeDasharray={s.dashed ? "4 3" : undefined}
        />
      ))}
    </Svg>
  );
}
