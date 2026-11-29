import {
  DRILL_ROUNDS,
  type DrillEvent,
  isSetRounds,
  randomCode,
  replay,
  thirdCardRounds,
} from "@set/core";
import { startTransition, useContext, useLayoutEffect, useRef, useState } from "react";
import { PixelRatio, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  ReduceMotion,
  useReducedMotion,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { activeNow, rankedClock } from "../clock";
import { type LocalResult, localDate } from "../db";
import { feedback } from "../feedback";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { hitSlop, radius, space, typography, useAccents } from "../ui";
import { CARD_GAP, CARD_RATIO, Card, REPRESS_MS } from "./Card";
import { BRIEF_MISS_MS, CardMotion } from "./CardMotion";
import { GameHud } from "./GameHud";
import { BoardWidthContext, GameSurface } from "./GameSurface";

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
  id: string | undefined,
  ranked: boolean,
) {
  const ref = useRef<{
    events: DrillEvent[];
    id: string;
    /** Ms since the first round; the HUD readout and the log share it, so they always agree. */
    elapsed: () => number;
    startedAt: number;
  }>(null);
  if (!ref.current) {
    const now = ranked ? rankedClock() : activeNow;
    const t0 = now();
    ref.current = {
      elapsed: () => now() - t0,
      events: [],
      id: id ?? randomCode(16),
      startedAt: Date.now(),
    };
  }
  const g = ref.current;
  const [round, setRound] = useState(0);
  const [missedRound, setMissedRound] = useState<number | null>(null);

  const answer = (value: Answer) => {
    const r = g.events.length;
    // A second touch before the next round has rendered, or after the last.
    if (r !== round) return false;
    const t = Math.floor(g.elapsed());
    // A contact that drops and lands again after the next round renders: each round remounts
    // its cards, so Card's own window does not reach it.
    if (r > 0 && t - g.events[r - 1].t < REPRESS_MS) return false;
    g.events.push({ answer: value, round: r, t });
    const correct = isCorrect(r, value);
    if (correct) feedback.set();
    else feedback.miss();
    // A transition renders after the queued haptic task instead of ahead of it (see feedback.ts).
    startTransition(() => {
      if (!correct) setMissedRound(r);
      if (r + 1 < DRILL_ROUNDS) setRound(r + 1);
    });
    if (r + 1 < DRILL_ROUNDS) return;
    const out = replay(mode, seed, g.events);
    if (!out.ok) throw new Error(`drill log rejected: ${out.reason}`);
    const { durationMs, meanMs, misses, score } = out.result;
    onFinish({
      challengeId: null,
      durationMs,
      events: g.events,
      id: g.id,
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

  return { answer, round, missedRound, elapsed: g.elapsed };
}

type Props = { seed: string; onFinish: (r: LocalResult) => void; id?: string; ranked?: boolean };

function useCardProps() {
  const settings = useSettings();
  return { theme: themeById(settings.theme) };
}

type Cards = { shown: number[]; options?: number[] };

function DrillBoard({
  shown,
  options,
  onAnswer,
  missed,
  round,
}: Cards & {
  /** Returns false when the drill ignored the answer. */
  onAnswer?: (id: number) => boolean | void;
  missed: (Cards & { n: number }) | null;
  round: number;
}) {
  const cardProps = useCardProps();
  const window = useWindowDimensions();
  const reduce = useReducedMotion();
  const [area, setArea] = useState({
    width: window.width - space.md * 2,
    height: window.height * 0.7,
  });
  const [ghost, setGhost] = useState<typeof missed>(null);
  const missedN = missed?.n;
  const setBoardWidth = useContext(BoardWidthContext)?.setWidth;

  // The missed round shows (dimmed, shaking) in place of the next one, which deals in only once
  // it has gone: the two drawn together put one card's symbols over another's.
  const missMs = reduce ? 120 : BRIEF_MISS_MS;
  const dealDelay = missed?.n === round ? missMs : 0;

  // A round number identifies the snapshot even when its parent rerenders. Only a new miss shows
  // it: `missed` stays set after its ghost is gone, so a Reduce Motion change must not replay it.
  // A layout effect, so the ghost mounts in the same frame as the round it times against.
  useLayoutEffect(() => {
    if (!missed) return;
    setGhost(missed);
    const timer = setTimeout(() => setGhost(null), missMs);
    return () => clearTimeout(timer);
  }, [missedN]);

  let cols = 1;
  let width = 0;
  for (let candidate = options ? 2 : 1; candidate <= 3; candidate++) {
    const rows = options
      ? 1 + Math.ceil(options.length / candidate)
      : Math.ceil(shown.length / candidate);
    const size = Math.min(
      (area.width - (candidate - 1) * CARD_GAP) / candidate,
      (area.height - (rows - 1) * CARD_GAP - (options ? space.md : 0)) / rows / CARD_RATIO,
    );
    if (size > width) {
      cols = candidate;
      width = size;
    }
  }
  const boardWidth = cols * width + (cols - 1) * CARD_GAP;

  // A spare pixel, taken back by the margin: cards that fill the row exactly can wrap.
  const spare = 1 / PixelRatio.get();
  useLayoutEffect(() => {
    setBoardWidth?.(boardWidth);
  }, [boardWidth, setBoardWidth]);

  const renderCards = (cards: Cards, displayOnly = false) => {
    const rows = cards.options
      ? [cards.shown]
      : Array.from({ length: Math.ceil(cards.shown.length / cols) }, (_, i) =>
          cards.shown.slice(i * cols, (i + 1) * cols),
        );
    const card = (id: number, answerable = false) => (
      <CardMotion key={id} entering={!displayOnly} delay={dealDelay}>
        <Card
          id={id}
          width={width}
          {...cardProps}
          testID={displayOnly ? `miss-card-${id}` : undefined}
          onPressIn={!displayOnly && answerable && onAnswer ? () => onAnswer(id) : undefined}
        />
      </CardMotion>
    );
    return (
      <View style={styles.cards}>
        <View
          testID={!displayOnly && cards.options ? "drill-shown" : undefined}
          style={styles.cards}
        >
          {rows.map((row, index) => (
            <View key={index} style={styles.row}>
              {row.map((id) => card(id))}
            </View>
          ))}
        </View>
        {cards.options && (
          <View
            testID={displayOnly ? undefined : "drill-options"}
            style={[styles.options, { width: boardWidth + spare, marginRight: -spare }]}
          >
            {cards.options.map((id) => card(id, true))}
          </View>
        )}
      </View>
    );
  };
  const fadeMs = reduce ? 120 : 60;
  const missFade = () => {
    "worklet";
    return {
      initialValues: { opacity: 0.5 },
      animations: {
        opacity: withDelay(
          missMs - fadeMs,
          withTiming(0, { duration: fadeMs, reduceMotion: ReduceMotion.Never }),
        ),
      },
    };
  };

  return (
    <View style={styles.board} onLayout={(e) => setArea(e.nativeEvent.layout)}>
      <View key={round}>{renderCards({ shown, options })}</View>
      {/* An answer while it shows moves on past it: drop it rather than draw it over that round. */}
      {ghost?.n === round && (
        <Animated.View
          // Prefixed: the miss of round n - 1 has n, the board's key for the round after it.
          key={`miss-${ghost.n}`}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          entering={missFade}
          style={styles.missed}
        >
          <CardMotion miss={ghost.n} briefMiss entering={false}>
            {renderCards(ghost, true)}
          </CardMotion>
        </Animated.View>
      )}
    </View>
  );
}

/** Req 10: 20 rounds of 3 cards, answered Yes or No. */
export function IsSetDrill({ seed, onFinish, id, ranked = false }: Props) {
  const [rounds] = useState(() => isSetRounds(seed));
  const { answer, round, missedRound, elapsed } = useDrill(
    "isset",
    seed,
    (r, a) => a === rounds[r].isSet,
    onFinish,
    id,
    ranked,
  );
  const accents = useAccents();

  return (
    <GameSurface>
      <GameHud
        status={`Round ${round + 1} of ${DRILL_ROUNDS}`}
        statusTestID="drill-round"
        elapsed={elapsed}
      />
      <DrillBoard
        shown={rounds[round].cards}
        round={round}
        missed={
          missedRound === null ? null : { shown: rounds[missedRound].cards, n: missedRound + 1 }
        }
      />
      <View style={styles.answers}>
        {([true, false] as const).map((v) => (
          <Pressable
            key={String(v)}
            testID={v ? "answer-yes" : "answer-no"}
            accessibilityRole="button"
            hitSlop={hitSlop}
            // A raw touch start, like Card: a Pressable's onPressIn misses a second thumb that
            // lands while the first is still down.
            onTouchStart={() => answer(v)}
            style={({ pressed }) => [
              styles.button,
              // Yes and No wear the green and red inks; the label still carries the answer.
              { backgroundColor: accents.fill[v ? 1 : 0], opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[typography.headline, { color: "#FFFFFF" }]}>{v ? "Yes" : "No"}</Text>
          </Pressable>
        ))}
      </View>
    </GameSurface>
  );
}

/** Req 11: 2 cards plus 6 options; tap the card that completes the set. */
export function ThirdCardDrill({ seed, onFinish, id, ranked = false }: Props) {
  const [rounds] = useState(() => thirdCardRounds(seed));
  const { answer, round, missedRound, elapsed } = useDrill(
    "third",
    seed,
    (r, a) => a === rounds[r].answer,
    onFinish,
    id,
    ranked,
  );
  const r = rounds[round];

  return (
    <GameSurface>
      <GameHud
        status={`Round ${round + 1} of ${DRILL_ROUNDS}`}
        statusTestID="drill-round"
        elapsed={elapsed}
      />
      <DrillBoard
        shown={r.shown}
        options={r.options}
        onAnswer={answer}
        round={round}
        missed={missedRound === null ? null : { ...rounds[missedRound], n: missedRound + 1 }}
      />
    </GameSurface>
  );
}

const styles = StyleSheet.create({
  answers: { flexDirection: "row", gap: space.md, padding: space.md },
  board: { flex: 1, marginHorizontal: space.md, alignItems: "center", justifyContent: "center" },
  button: {
    flex: 1,
    borderRadius: radius.control,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
  },
  cards: { alignItems: "center", gap: CARD_GAP },
  missed: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.5,
  },
  options: { flexDirection: "row", flexWrap: "wrap", gap: CARD_GAP, marginTop: space.md },
  row: { flexDirection: "row", gap: CARD_GAP, justifyContent: "center" },
});
