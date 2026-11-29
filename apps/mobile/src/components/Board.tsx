import { memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PixelRatio, View, useWindowDimensions } from "react-native";
import Animated, {
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSettings } from "../settings";
import { type Theme, themeById } from "../themes";
import { space } from "../ui";
import { CARD_RATIO, Card } from "./Card";
import { CardMotion } from "./CardMotion";
import { BoardWidthContext } from "./GameSurface";
import { LockoutOverlay } from "./LockoutOverlay";
import { type Take, type TakeSnapshot, TakeGhosts } from "./TakeGhosts";

const GAP = 10;
const rowWidth = (cols: number, cardW: number) => cols * cardW + (cols - 1) * GAP;

/**
 * Choose 3-7 columns for the largest portrait cards, reserving at least four rows.
 * A phone board with 12 cards lands on 3x4; denser boards can widen instead of
 * shrinking into seven thin rows.
 */
export function boardLayout(
  width: number,
  height: number,
  count: number,
): { cols: number; cardW: number } {
  let best = { cols: 3, cardW: 0 };
  for (let cols = 3; cols <= 7; cols++) {
    const rows = Math.max(4, Math.ceil(count / cols));
    const cardW = Math.min(
      (width - (cols - 1) * GAP) / cols,
      (height - (rows - 1) * GAP) / rows / CARD_RATIO,
    );
    if (cardW > best.cardW) best = { cols, cardW };
  }
  return best;
}

// A tap changes one card. Re-rendering all twelve held the next tap's haptic behind the render.
const BoardCard = memo(function BoardCard({
  entering,
  miss,
  onPressIn,
  ...card
}: {
  entering: boolean;
  id: number;
  miss: number;
  onPressIn?: (id: number) => void;
  selected: boolean;
  theme: Theme;
  width: number;
}) {
  return (
    <CardMotion entering={entering} miss={miss}>
      <Card {...card} onPressIn={onPressIn && (() => onPressIn(card.id))} />
    </CardMotion>
  );
});

type Props = {
  cards: number[];
  /** `performance.now()` timestamp when the wrong-claim lockout ends, independent of animation. */
  lockoutUntil?: number;
  selected?: number[];
  onPressIn?: (id: number) => void;
  lastTake?: Take | null;
  lastMiss?: { cards: number[]; n: number } | null;
  uid?: string;
  takeLabel?: string;
};

export function Board({
  cards,
  lockoutUntil,
  selected = [],
  onPressIn,
  lastTake,
  lastMiss,
  uid,
  takeLabel,
}: Props) {
  const settings = useSettings();
  const theme = themeById(settings.theme);
  const window = useWindowDimensions();

  // Stable across renders, for BoardCard's memo.
  const pressRef = useRef(onPressIn);
  pressRef.current = onPressIn;
  const press = useCallback((id: number) => pressRef.current?.(id), []);
  const reduce = useReducedMotion();
  const [area, setArea] = useState({
    width: window.width - 2 * space.md,
    height: window.height * 0.7,
  });
  const layout = boardLayout(area.width, area.height, cards.length);
  const cols = layout.cols;

  // Cards sit a pixel under the exact fit, so the row below still fits the area with its spare.
  const cardW = (Math.floor(layout.cardW * PixelRatio.get()) - 1) / PixelRatio.get();
  const boardWidth = rowWidth(cols, cardW);

  // Cards that fill the row exactly can round past it in Yoga's float math and wrap the last card
  // to the next line, so the row gets one spare pixel. The margin takes it back, so the cards
  // still center where the take ghosts are drawn.
  const spare = 1 / PixelRatio.get();
  const setBoardWidth = useContext(BoardWidthContext)?.setWidth;
  const previous = useRef({ cards, cols, cardW, area, n: lastTake?.n });
  const [ghosts, setGhosts] = useState<TakeSnapshot[]>([]);
  const [miss, setMiss] = useState<Props["lastMiss"]>(null);
  const seenMiss = useRef(lastMiss?.n);
  const opacity = useSharedValue(1);
  // Only the first deal flips in; cards that replace a take or fill out the board just appear.
  const [dealt] = useState(() => new Set(cards));
  const lockout = useRef({ until: lockoutUntil, missN: lastMiss?.n, delay: 0 });
  const lockoutDelay = reduce
    ? 0
    : lockoutUntil !== lockout.current.until
      ? lastMiss && lastMiss.n !== lockout.current.missN
        ? 260
        : 0
      : lockout.current.delay;

  useLayoutEffect(() => {
    setBoardWidth?.(boardWidth);
  }, [boardWidth, setBoardWidth]);

  useLayoutEffect(() => {
    lockout.current = { until: lockoutUntil, missN: lastMiss?.n, delay: lockoutDelay };
  }, [lastMiss?.n, lockoutDelay, lockoutUntil]);

  useLayoutEffect(() => {
    const prev = previous.current;
    if (lastTake && lastTake.n !== prev.n) {
      const width = rowWidth(prev.cols, prev.cardW);
      const rows = Math.ceil(prev.cards.length / prev.cols);
      const height = rows * prev.cardW * CARD_RATIO + (rows - 1) * GAP;
      const slots = lastTake.cards.flatMap((id) => {
        const index = prev.cards.indexOf(id);
        return index < 0
          ? []
          : [
              {
                id,
                width: prev.cardW,
                x: (prev.area.width - width) / 2 + (index % prev.cols) * (prev.cardW + GAP),
                y:
                  (prev.area.height - height) / 2 +
                  Math.floor(index / prev.cols) * (prev.cardW * CARD_RATIO + GAP),
              },
            ];
      });
      if (slots.length) {
        setGhosts((active) => [
          ...active,
          { n: lastTake.n, own: !lastTake.by || lastTake.by === uid, label: takeLabel, slots },
        ]);
      }
    }
    previous.current = { cards, cols, cardW, area, n: lastTake?.n };
  }, [area, cards, cardW, cols, lastTake, takeLabel, uid]);

  useEffect(() => {
    if (!lastMiss || lastMiss.n === seenMiss.current) return;
    seenMiss.current = lastMiss.n;
    setMiss(lastMiss);
    const timer = setTimeout(() => setMiss(null), reduce ? 120 : 260);
    return () => clearTimeout(timer);
  }, [lastMiss, reduce]);

  useEffect(() => {
    const remaining = (lockoutUntil ?? 0) - performance.now();
    const timing = { duration: 120, reduceMotion: ReduceMotion.Never };
    opacity.value =
      remaining <= 0
        ? withTiming(1, timing)
        : withDelay(
            lockoutDelay,
            withSequence(
              withTiming(0.35, timing),
              withDelay(Math.max(0, remaining - lockoutDelay - 120), withTiming(1, timing)),
            ),
          );
  }, [lockoutDelay, lockoutUntil, opacity]);
  const dim = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const removeGhosts = useCallback(
    (n: number) => setGhosts((active) => active.filter((g) => g.n !== n)),
    [],
  );

  return (
    <View
      style={{
        flex: 1,
        marginHorizontal: space.md,
        alignItems: "center",
        justifyContent: "center",
      }}
      onLayout={(e) => setArea(e.nativeEvent.layout)}
    >
      <Animated.View
        testID="board"
        layout={reduce ? undefined : LinearTransition.duration(200)}
        style={[
          {
            width: boardWidth + spare,
            marginRight: -spare,
            flexDirection: "row",
            flexWrap: "wrap",
            gap: GAP,
          },
          dim,
        ]}
      >
        {cards.map((id) => (
          <BoardCard
            key={id}
            id={id}
            entering={dealt.has(id)}
            miss={miss?.cards.includes(id) ? miss.n : 0}
            theme={theme}
            width={cardW}
            selected={selected.includes(id)}
            onPressIn={onPressIn && press}
          />
        ))}
      </Animated.View>
      {/* Visual copies never hold removed cards in the interactive board. */}
      {ghosts.map((take) => (
        <TakeGhosts key={take.n} take={take} theme={theme} onDone={removeGhosts} />
      ))}
      {lockoutUntil !== undefined && (
        <LockoutOverlay key={lockoutUntil} until={lockoutUntil} delay={lockoutDelay} />
      )}
    </View>
  );
}
