import {
  DRILL_ROUNDS,
  type DrillEvent,
  isSetRounds,
  randomCode,
  replay,
  thirdCardRounds,
} from "@trios/core";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { type LocalResult, localDate } from "../db";
import { feedback } from "../feedback";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { Card } from "./Card";

type DrillMode = "isset" | "third";
type Answer = boolean | number;

/**
 * One answer per round, logged as `{t, round, answer}` (req 6). Drills have
 * no lockout (req 12): every answer advances. The result is derived by the
 * same replay the server runs, so the stored score can never disagree with it.
 */
function useDrill(
  mode: DrillMode,
  seed: string,
  isCorrect: (round: number, answer: Answer) => boolean,
  onFinish: (r: LocalResult) => void,
) {
  const ref = useRef<{ events: DrillEvent[]; startedAt: number; t0: number }>(null);
  ref.current ??= { events: [], startedAt: Date.now(), t0: performance.now() };
  const g = ref.current;
  const [round, setRound] = useState(0);

  const answer = (value: Answer) => {
    const r = g.events.length;
    if (r >= DRILL_ROUNDS) return;
    g.events.push({ answer: value, round: r, t: Math.floor(performance.now() - g.t0) });
    if (isCorrect(r, value)) feedback.set();
    else feedback.miss();
    if (r + 1 < DRILL_ROUNDS) return setRound(r + 1);
    const out = replay(mode, seed, g.events);
    if (!out.ok) throw new Error(`drill log rejected: ${out.reason}`);
    const { durationMs, meanMs, misses, score } = out.result;
    onFinish({
      challengeId: null,
      durationMs,
      events: g.events,
      id: randomCode(16),
      localDate: localDate(new Date(g.startedAt)),
      meanMs,
      misses,
      mode,
      score,
      seed,
      startedAt: g.startedAt,
      uid: null,
    });
  };

  return { answer, round };
}

type Props = { seed: string; onFinish: (r: LocalResult) => void };

function useCardProps() {
  const settings = useSettings();
  return { colorblind: settings.colorblind, theme: themeById(settings.theme) };
}

function RoundLabel({ round }: { round: number }) {
  return (
    <Text testID="drill-round" style={styles.round}>
      Round {round + 1} of {DRILL_ROUNDS}
    </Text>
  );
}

/** Req 10: 20 rounds of 3 cards, answered Yes or No. */
export function IsSetDrill({ seed, onFinish }: Props) {
  const [rounds] = useState(() => isSetRounds(seed));
  const { answer, round } = useDrill("isset", seed, (r, a) => a === rounds[r].isSet, onFinish);
  const cardProps = useCardProps();
  const width = Math.min(useWindowDimensions().width * 0.6, 320);

  return (
    <View style={styles.drill}>
      <RoundLabel round={round} />
      <View style={styles.column}>
        {rounds[round].cards.map((id) => (
          <Card key={id} id={id} width={width} {...cardProps} />
        ))}
      </View>
      <View style={styles.row}>
        {([true, false] as const).map((v) => (
          <Pressable
            key={String(v)}
            testID={v ? "answer-yes" : "answer-no"}
            accessibilityRole="button"
            onPressIn={() => answer(v)}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{v ? "Yes" : "No"}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Req 11: 2 cards plus 6 options; tap the card that completes the set. */
export function ThirdCardDrill({ seed, onFinish }: Props) {
  const [rounds] = useState(() => thirdCardRounds(seed));
  const { answer, round } = useDrill("third", seed, (r, a) => a === rounds[r].answer, onFinish);
  const cardProps = useCardProps();
  const width = Math.min((useWindowDimensions().width - 64) / 3, 220);
  const r = rounds[round];

  return (
    <View style={styles.drill}>
      <RoundLabel round={round} />
      <View testID="drill-shown" style={styles.row}>
        {r.shown.map((id) => (
          <Card key={id} id={id} width={width} {...cardProps} />
        ))}
      </View>
      <View testID="drill-options" style={[styles.row, styles.wrap, { width: 3 * width + 16 }]}>
        {r.options.map((id) => (
          <Card key={id} id={id} width={width} {...cardProps} onPressIn={() => answer(id)} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: "#222", borderRadius: 12, minWidth: 120, padding: 16 },
  buttonText: { color: "#fff", fontSize: 20, fontWeight: "600", textAlign: "center" },
  column: { alignItems: "center", gap: 8 },
  drill: { alignItems: "center", flex: 1, gap: 24, justifyContent: "center" },
  round: { fontSize: 18, fontVariant: ["tabular-nums"], fontWeight: "600" },
  row: { flexDirection: "row", gap: 8, justifyContent: "center" },
  wrap: { flexWrap: "wrap" },
});
