import Svg, { Polyline } from "react-native-svg";

const W = 300;
const H = 80;
const PAD = 4;

type Props = {
  /** Up to two series over the same x positions; null values are gaps. */
  series: { color: string; dashed?: boolean; values: (number | null)[] }[];
  testID?: string;
};

/** A minimal line chart: points spaced evenly in order, y scaled to the series' range. */
export function LineChart({ series, testID }: Props) {
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const lo = Math.min(...all);
  const span = Math.max(...all) - lo || 1;
  const n = Math.max(...series.map((s) => s.values.length));
  const x = (i: number) => (n === 1 ? W / 2 : PAD + (i * (W - 2 * PAD)) / (n - 1));
  const y = (v: number) => H - PAD - ((v - lo) * (H - 2 * PAD)) / span;
  return (
    <Svg testID={testID} width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      {series.map((s, k) => (
        <Polyline
          key={k}
          points={s.values
            .map((v, i) => (v === null ? null : `${x(i)},${y(v)}`))
            .filter(Boolean)
            .join(" ")}
          fill="none"
          stroke={s.color}
          strokeWidth={2}
          strokeDasharray={s.dashed ? "4 3" : undefined}
        />
      ))}
    </Svg>
  );
}
