import { memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PixelRatio, View, useWindowDimensions } from "react-native";
import Animated, {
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
import { type BoardContacts, CARD_GAP, CARD_RATIO, Card } from "./Card";
import { BoardWidthContext } from "./GameSurface";
import { LockoutOverlay } from "./LockoutOverlay";
import { type Rect, type Take, type TakeSnapshot, TakeGhosts, ghostReach } from "./TakeGhosts";

const rowWidth = (cols: number, cardW: number) => cols * cardW + (cols - 1) * CARD_GAP;

/** Where the card at `index` of `count` sits in the board area. */
function slotRect(
  index: number,
  count: number,
  cols: number,
  cardW: number,
  area: { width: number; height: number },
): Rect {
  const rows = Math.ceil(count / cols);
  const height = rows * cardW * CARD_RATIO + (rows - 1) * CARD_GAP;
  return {
    width: cardW,
    x: (area.width - rowWidth(cols, cardW)) / 2 + (index % cols) * (cardW + CARD_GAP),
    y: (area.height - height) / 2 + Math.floor(index / cols) * (cardW * CARD_RATIO + CARD_GAP),
  };
}

function meets(a: Rect, b: Rect) {
  const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;
  return (
    overlap(a.x, a.x + a.width, b.x, b.x + b.width) &&
    overlap(a.y, a.y + a.width * CARD_RATIO, b.y, b.y + b.width * CARD_RATIO)
  );
}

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
      (width - (cols - 1) * CARD_GAP) / cols,
      (height - (rows - 1) * CARD_GAP) / rows / CARD_RATIO,
    );
    if (cardW > best.cardW) best = { cols, cardW };
  }
  return best;
}

// A tap changes one card. Re-rendering all twelve held the next tap's haptic behind the render.
const BoardCard = memo(function BoardCard({
  entering,
  hidden,
  miss,
  reveal,
  onPressIn,
  ...card
}: {
  disabled?: boolean;
  entering: boolean;
  hidden: boolean;
  id: number;
  miss: number;
  reveal: boolean;
  onPressIn?: (id: number) => boolean | void;
  selected: boolean;
  contacts: BoardContacts;
  theme: Theme;
  width: number;
}) {
  return (
    <Card
      {...card}
      motion={{ entering, hidden, miss, reveal }}
      onPressIn={onPressIn && (() => onPressIn(card.id))}
    />
  );
});

type Props = {
  cards: number[];
  disabled?: boolean;
  /** `performance.now()` timestamp when the wrong-claim lockout ends, independent of animation. */
  lockoutUntil?: number;
  selected?: number[];
  /** Returns false when the game ignored the tap. */
  onPressIn?: (id: number) => boolean | void;
  lastTake?: Take | null;
  lastMiss?: { cards: number[]; n: number } | null;
  uid?: string;
  takeLabel?: string;
};

export function Board({
  cards,
  disabled,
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
  // Only the first deal flips in; cards that replace a take or fill out the board appear without a
  // flip (and wait out any ghost over them, see `hidden`).
  const [dealt] = useState(() => new Set(cards));

  const [contacts] = useState<BoardContacts>(() => ({ recent: [], moving: new Set() }));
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

  // A new take's ghosts, worked out during render so the cards under them hide in the same commit.
  const prev = previous.current;
  const slots =
    lastTake && lastTake.n !== prev.n
      ? lastTake.cards.flatMap((id) => {
          const index = prev.cards.indexOf(id);
          return index < 0
            ? []
            : [{ id, ...slotRect(index, prev.cards.length, prev.cols, prev.cardW, prev.area) }];
        })
      : [];
  const pending: TakeSnapshot | null =
    lastTake && slots.length
      ? {
          n: lastTake.n,
          covered: [],
          left: [],
          own: !lastTake.by || lastTake.by === uid,
          label: takeLabel,
          slots,
        }
      : null;

  // A found card stays in play. Its next selection or miss replaces its own ghost,
  // just as a new take replaces any older ghost it lands on.
  const fixed = !!lastTake && lastTake.cards.every((id) => cards.includes(id));
  const responding = (id: number) => selected.includes(id) || !!miss?.cards.includes(id);
  const cover = (take: TakeSnapshot): TakeSnapshot => {
    const ids = take.slots
      .filter(
        (slot) =>
          !take.covered.includes(slot.id) &&
          ((cards.includes(slot.id) && responding(slot.id)) ||
            (take !== pending &&
              pending?.slots.some((s) => meets(ghostReach(slot), ghostReach(s))))),
      )
      .map((slot) => slot.id);
    return ids.length ? { ...take, covered: [...take.covered, ...ids] } : take;
  };
  const updateTakes = (active: TakeSnapshot[]) => {
    const next = active.map(cover);
    if (pending) next.push(cover(pending));
    return next;
  };

  // Draw the change in this commit and keep it when the card is deselected.
  const takes = updateTakes(ghosts);

  useLayoutEffect(() => {
    if (takes.some((take, i) => take !== ghosts[i])) setGhosts(updateTakes);

    // A take can shift the whole grid. Keep displaced targets through the native mount.
    if (cards !== prev.cards) {
      prev.cards.forEach((id, index) => {
        if (cards.length !== prev.cards.length || cards[index] !== id) contacts.moving.add(id);
      });
      for (const p of contacts.recent) if (contacts.moving.has(p.id)) p.moved = true;
    } else if (!takes.length) contacts.moving.clear();
    previous.current = { cards, cols, cardW, area, n: lastTake?.n };
  });

  useEffect(() => {
    if (lastMiss?.n === seenMiss.current) return;
    seenMiss.current = lastMiss?.n;
    setMiss(lastMiss);
  }, [lastMiss]);

  useEffect(() => {
    if (!miss) return;
    const timer = setTimeout(() => setMiss(null), reduce ? 120 : 260);
    return () => clearTimeout(timer);
  }, [miss, reduce]);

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
  // A card drawn where a ghost still is (a replacement, a found card on a fixed board, or one the
  // re-layout put there) stays hidden until that ghost has gone: the ghost shrinks and fades, and
  // both cards' symbols would show at once. Each ghost reports when its fade ends; a take outlives
  // its ghosts (another player's name stays 600ms).
  const live = takes.flatMap((take) =>
    take.slots
      .filter((slot) => !take.covered.includes(slot.id) && !take.left.includes(slot.id))
      .map(ghostReach),
  );
  const hidden = new Set<number>();
  if (live.length)
    cards.forEach((id, index) => {
      const rect = slotRect(index, cards.length, cols, cardW, area);
      if (live.some((reach) => meets(rect, reach))) hidden.add(id);
    });
  const leave = useCallback(
    (n: number, id: number) =>
      setGhosts((active) =>
        active.map((take) => (take.n === n ? { ...take, left: [...take.left, id] } : take)),
      ),
    [],
  );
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
      {/* No layout transition: sliding cards pass through each other, so a re-layout jumps. */}
      <Animated.View
        testID="board"
        style={[
          {
            width: boardWidth + spare,
            marginRight: -spare,
            flexDirection: "row",
            flexWrap: "wrap",
            gap: CARD_GAP,
          },
          dim,
        ]}
      >
        {cards.map((id) => (
          <BoardCard
            key={id}
            disabled={disabled}
            id={id}
            entering={dealt.has(id)}
            hidden={hidden.has(id)}
            reveal={fixed && responding(id)}
            miss={miss?.cards.includes(id) ? miss.n : 0}
            theme={theme}
            width={cardW}
            selected={selected.includes(id)}
            contacts={contacts}
            onPressIn={onPressIn && press}
          />
        ))}
      </Animated.View>
      {/* The taken cards are drawn as copies over the board, so the interactive board never keeps them. */}
      {takes.map((take) => (
        <TakeGhosts key={take.n} take={take} theme={theme} onLeft={leave} onDone={removeGhosts} />
      ))}
      {lockoutUntil !== undefined && (
        <LockoutOverlay key={lockoutUntil} until={lockoutUntil} delay={lockoutDelay} />
      )}
    </View>
  );
}
