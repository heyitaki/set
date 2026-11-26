import { type ReactNode, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
} from "react-native-reanimated";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { CARD_RATIO, Card } from "./Card";
import { LockoutOverlay } from "./LockoutOverlay";

const GAP = 8;
const ANIM_MS = 150;

/**
 * Grid for portrait cards (req 36): the column count (3+) that gives the
 * biggest cards. A 12-card phone board lands on 3x4; 15-21 cards widen the
 * grid instead of shrinking into 7 thin rows. Always reserves at least 4 rows.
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

/**
 * Req 37's 150 ms animations on the UI thread: selection scale, deal
 * (entering), set taken (exiting), and compaction (layout). Reduce Motion
 * turns all of them off.
 */
function Slot({ selected, children }: { selected: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const style = useAnimatedStyle(
    () => ({
      transform: [{ scale: withTiming(selected ? 0.94 : 1, { duration: reduce ? 0 : ANIM_MS }) }],
    }),
    [selected, reduce],
  );
  return (
    <Animated.View
      entering={reduce ? undefined : FadeIn.duration(ANIM_MS)}
      exiting={reduce ? undefined : FadeOut.duration(ANIM_MS)}
      layout={reduce ? undefined : LinearTransition.duration(ANIM_MS)}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

type Props = {
  cards: number[];
  /** `performance.now()` timestamp the wrong-claim lockout ends at (req 12). */
  lockoutUntil?: number;
  selected?: number[];
  onPressIn?: (id: number) => void;
};

export function Board({ cards, lockoutUntil, selected = [], onPressIn }: Props) {
  const settings = useSettings();
  const theme = themeById(settings.theme);
  const window = useWindowDimensions();
  // Window-based guess until the first layout pass reports the real area.
  const [area, setArea] = useState({ width: window.width - 32, height: window.height * 0.7 });
  const { cols, cardW } = boardLayout(area.width, area.height, cards.length);

  return (
    <View
      style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
      onLayout={(e) => setArea(e.nativeEvent.layout)}
    >
      <View
        testID="board"
        style={{
          width: cols * cardW + (cols - 1) * GAP,
          flexDirection: "row",
          flexWrap: "wrap",
          gap: GAP,
        }}
      >
        {cards.map((id) => (
          <Slot key={id} selected={selected.includes(id)}>
            <Card
              id={id}
              theme={theme}
              colorblind={settings.colorblind}
              width={cardW}
              selected={selected.includes(id)}
              onPressIn={onPressIn && (() => onPressIn(id))}
            />
          </Slot>
        ))}
        {lockoutUntil !== undefined && <LockoutOverlay key={lockoutUntil} until={lockoutUntil} />}
      </View>
    </View>
  );
}
