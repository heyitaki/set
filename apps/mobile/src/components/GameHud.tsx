import { router } from "expo-router";
import { type ReactNode, useContext, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { preloadFeedback } from "../feedback";
import { formatClock, plural } from "../modes";
import { useSettings } from "../settings";
import { Icon, minTarget, numeric, space, typography, useColors } from "../ui";
import { CARD_GAP } from "./Card";
import { BoardWidthContext } from "./GameSurface";

type Props = {
  /** The counter under the clock; omitted where `deckLeft` shows instead (full deck, rooms). */
  status?: string;
  statusTestID?: string;
  /** Omitted: the readout ticks from `elapsed`. Null: no clock (a rejoined room game would restart it). */
  clock?: string | null;
  /** Drills: ms since the first round, from the same clock as the drill's log. */
  elapsed?: () => number;
  /** Cards left in the deck: a card-stack glyph and the number, no word. */
  deckLeft?: number;
  notice?: ReactNode;
};

// The readouts cap Dynamic Type so the stack stays about a row tall, and shrink rather than wrap.
const readout = {
  maxFontSizeMultiplier: 1.3,
  numberOfLines: 1,
  adjustsFontSizeToFit: true,
} as const;

function Clock({
  value,
  align,
  elapsed: since,
}: {
  value?: string;
  align: "center" | "right";
  elapsed?: () => number;
}) {
  const colors = useColors();

  // Whole seconds, so the 100ms tick re-renders only when the readout changes.
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (value !== undefined || !since) return;
    const timer = setInterval(() => setElapsed(Math.floor(since() / 1000)), 100);
    return () => clearInterval(timer);
  }, [since, value]);
  return (
    <Text
      testID="game-clock"
      {...readout}
      style={[
        styles.clock,
        numeric,
        {
          color: colors.label,
          textAlign: align,
          maxWidth: align === "center" ? ISLAND_CLOCK_MAX_WIDTH : undefined,
        },
      ]}
    >
      {value ?? formatClock(elapsed)}
    </Text>
  );
}

export function GameHud({
  status,
  statusTestID = "game-status",
  clock,
  elapsed,
  deckLeft,
  notice,
}: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const boardWidth = useContext(BoardWidthContext)?.width;
  const hudInset = boardWidth === undefined ? space.md : (width - boardWidth) / 2;
  const { sounds } = useSettings();
  useEffect(preloadFeedback, [sounds]);

  // Island phones put the HUD in the ears: the Back control centered between the left screen edge
  // and the island, the readouts likewise on the right, both centered on the island's height.
  // Elsewhere it is a bar right under the top safe inset: notch ears are too short for the
  // two-line readout, whose top corner would reach the screen's curve on the older, wider
  // notches; a home-button phone reports a zero inset with the status bar hidden, so it keeps
  // a margin there.
  const island = insets.top >= ISLAND_INSET && width >= ISLAND_MIN_WIDTH;
  const ear = (width - ISLAND_WIDTH) / 2;
  const top = island
    ? insets.top - ISLAND_CENTER_ABOVE_INSET - minTarget / 2
    : Math.max(insets.top, space.sm);
  const height = island ? insets.top : top + minTarget;
  const leftSlot = island
    ? { left: 0, width: ear, alignItems: "center" as const }
    : { left: hudInset };
  const rightSlot = island
    ? { right: 0, width: ear, paddingHorizontal: space.sm, alignItems: "center" as const }
    : { right: hudInset, maxWidth: width / 2, alignItems: "flex-end" as const };
  const align = island ? "center" : "right";
  const alone = clock === null;
  const counterColor = alone ? colors.label : colors.hudSecondaryLabel;
  const counter = [alone ? styles.clock : styles.status, numeric, { color: counterColor }];

  return (
    // Only Back takes touches. The HUD sits against the board's top row, so a touch anywhere else on
    // it is a finger that landed just above a card and must reach that card's hitSlop.
    <View testID="game-hud" pointerEvents="box-none" style={{ height, zIndex: 2 }}>
      <View
        testID="hud-back-slot"
        pointerEvents="box-none"
        style={[styles.slot, { top }, leftSlot]}
      >
        <Pressable
          accessibilityRole="button"
          // Starts with the visible word, so Voice Control's "Tap Back" finds it.
          accessibilityLabel="Back, leave game"
          // In a solo game the bar's row ends on the board's top edge. Back's touch area moves up
          // by a card's reach so a finger just above the top-left card selects it instead of leaving.
          hitSlop={island ? undefined : { top: CARD_GAP / 2, bottom: -CARD_GAP / 2 }}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          style={({ pressed }) => [styles.back, { opacity: pressed ? 0.4 : 1 }]}
        >
          <Icon
            name="chevron.left"
            size={17}
            weight="semibold"
            color={colors.label}
            maxFontSizeMultiplier={readout.maxFontSizeMultiplier}
          />
          <Text
            maxFontSizeMultiplier={readout.maxFontSizeMultiplier}
            style={[typography.body, { color: colors.label }]}
          >
            Back
          </Text>
        </Pressable>
      </View>

      {/* The clock over the counter; without a clock the counter takes its place and style. */}
      <View
        testID="hud-readout-slot"
        pointerEvents="none"
        style={[styles.slot, { top }, rightSlot]}
      >
        {clock !== null && <Clock value={clock} align={align} elapsed={elapsed} />}
        {status !== undefined && (
          <Text testID={statusTestID} {...readout} style={[counter, { textAlign: align }]}>
            {status}
          </Text>
        )}
        {deckLeft !== undefined && (
          <View
            accessible
            accessibilityLabel={`${plural(deckLeft, "card")} left`}
            style={styles.deck}
          >
            <Icon
              name="rectangle.portrait.on.rectangle.portrait"
              size={alone ? 15 : 12}
              color={counterColor}
              maxFontSizeMultiplier={readout.maxFontSizeMultiplier}
            />
            <Text testID="deck-left" {...readout} style={counter}>
              {deckLeft}
            </Text>
          </View>
        )}
      </View>
      {notice && (
        <View pointerEvents="box-none" style={[styles.notice, { top: height + space.sm }]}>
          {notice}
        </View>
      )}
    </View>
  );
}

/**
 * Measured on iOS 26 simulators: the Dynamic Island is 125.3pt wide (rounded up here) on every
 * island iPhone, and its center sits 29.7pt above the top safe inset (iPhone 16 at a 59pt inset,
 * 17 Pro and Pro Max at 62pt, Air at 68pt). 59pt is the smallest island inset; notch phones
 * report 44-50pt.
 */
const ISLAND_WIDTH = 126;
const ISLAND_CENTER_ABOVE_INSET = 29.7;
const ISLAND_INSET = 59;

/**
 * The narrowest island phones are 393pt wide. Display Zoom shrinks the Air to about 375pt with an
 * inset still past 59pt, where the measurements above no longer hold, so it gets the bar.
 */
const ISLAND_MIN_WIDTH = 390;

/** Fits 9:59:59 at the 1.3 text cap; a wider clock would reach the screen's rounded corner. */
const ISLAND_CLOCK_MAX_WIDTH = 88;

const styles = StyleSheet.create({
  // Tight leading keeps the two-line stack within the island's height at the default text size.
  clock: { ...typography.headline, lineHeight: 20 },
  deck: { flexDirection: "row", alignItems: "center", gap: 3 },

  // The chevron and "Back" read as one iOS back button; the 44pt row is the whole hit target
  // (in the bar, shifted up 5pt by hitSlop).
  back: {
    height: minTarget,
    minWidth: minTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  notice: {
    position: "absolute",
    left: space.md,
    right: space.md,
    alignItems: "center",
    gap: space.xs,
  },
  slot: { position: "absolute", height: minTarget, justifyContent: "center" },
  status: { ...typography.footnote, lineHeight: 16, fontWeight: "600" },
});
