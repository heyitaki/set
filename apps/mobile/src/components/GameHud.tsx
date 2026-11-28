import { router } from "expo-router";
import { type ReactNode, useContext, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { preloadFeedback } from "../feedback";
import { formatMs } from "../modes";
import { Icon, numeric, space, typography, useColors } from "../ui";
import { BoardWidthContext } from "./GameSurface";

type Props = {
  /** Omitted: the clock stands alone (or, with no clock, the home icon). */
  status?: string;
  statusTestID?: string;
  /** Omitted: a local clock from mount (drills). Null: no clock (a rejoined room game would restart it). */
  clock?: string | null;
  notice?: ReactNode;
};

// Both readouts cap Dynamic Type so the stack fits an ear or the bar, and shrink rather than wrap.
const readout = {
  maxFontSizeMultiplier: 1.3,
  numberOfLines: 1,
  adjustsFontSizeToFit: true,
} as const;

function Clock({ value, align }: { value?: string; align: "center" | "right" }) {
  const colors = useColors();
  const [start] = useState(() => performance.now());
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (value !== undefined) return;
    const timer = setInterval(() => setElapsed(performance.now() - start), 100);
    return () => clearInterval(timer);
  }, [start, value]);
  return (
    <Text
      testID="game-clock"
      {...readout}
      style={[styles.clock, numeric, { color: colors.label, textAlign: align }]}
    >
      {value ?? formatMs(elapsed)}
    </Text>
  );
}

export function GameHud({ status, statusTestID = "game-status", clock, notice }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const boardWidth = useContext(BoardWidthContext)?.width;
  const hudInset = boardWidth === undefined ? space.md : (width - boardWidth) / 2;
  useEffect(preloadFeedback, []);

  // Island phones put the HUD in the ears: the home icon centered between the left screen edge
  // and the island, the readouts likewise on the right, both centered on the island's height.
  // Elsewhere it is a bar right under the top safe inset: notch ears are too short for the
  // two-line readout, whose top corner would reach the screen's curve on the older, wider
  // notches; a home-button phone reports a zero inset with the status bar hidden, so it keeps
  // a margin there.
  const island = insets.top >= ISLAND_INSET;
  const ear = (width - ISLAND_WIDTH) / 2;
  const top = island
    ? insets.top - ISLAND_CENTER_ABOVE_INSET - BAR / 2
    : Math.max(insets.top, space.sm);
  const height = island ? insets.top : top + BAR;
  const leftSlot = island
    ? { left: 0, width: ear, alignItems: "center" as const }
    : { left: hudInset };
  const rightSlot = island
    ? { right: 0, width: ear, paddingHorizontal: space.sm, alignItems: "center" as const }
    : { right: hudInset, maxWidth: width / 2, alignItems: "flex-end" as const };
  const align = island ? "center" : "right";

  return (
    <View style={{ height, zIndex: 2 }}>
      <View style={[styles.slot, { top }, leftSlot]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Leave game"
          hitSlop={(BAR - HOME) / 2}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          style={({ pressed }) => [styles.home, { opacity: pressed ? 0.4 : 1 }]}
        >
          <Icon name="house" size={22} color={colors.secondaryLabel} maxFontSizeMultiplier={1.3} />
        </Pressable>
      </View>
      {/* The clock over the counter; without a clock the counter takes its place and style. */}
      {(clock !== null || status !== undefined) && (
        <View style={[styles.slot, { top }, rightSlot]}>
          {clock !== null && <Clock value={clock} align={align} />}
          {status !== undefined && (
            <Text
              testID={statusTestID}
              {...readout}
              minimumFontScale={0.8}
              style={[
                clock === null ? styles.clock : styles.status,
                numeric,
                { color: clock === null ? colors.label : colors.secondaryLabel, textAlign: align },
              ]}
            >
              {status}
            </Text>
          )}
        </View>
      )}
      {notice && (
        <View pointerEvents="box-none" style={[styles.notice, { top: height + space.sm }]}>
          {notice}
        </View>
      )}
    </View>
  );
}

/**
 * Measured on iOS 26 simulators: the Dynamic Island is 125pt wide on every island iPhone, and
 * its center sits 29.7pt above the top safe inset (iPhone 16 at a 59pt inset, 17 Pro and Pro Max
 * at 62pt, Air at 68pt). 59pt is the smallest island inset; notch phones report 44-50pt.
 */
const ISLAND_WIDTH = 126;
const ISLAND_CENTER_ABOVE_INSET = 29.7;
const ISLAND_INSET = 59;
/** The home glyph's box, with hit slop to a 44pt target. */
const HOME = 24;
/** The HUD row's height: the home icon's 44pt target, so its hit slop stays off the board. */
const BAR = 44;

const styles = StyleSheet.create({
  // Tight leading keeps the two-line stack within the island's height and the bar.
  clock: { ...typography.headline, lineHeight: 20 },
  home: { width: HOME, height: HOME, alignItems: "center", justifyContent: "center" },
  notice: {
    position: "absolute",
    left: space.md,
    right: space.md,
    alignItems: "center",
    gap: space.xs,
  },
  slot: { position: "absolute", height: BAR, justifyContent: "center" },
  status: { ...typography.footnote, lineHeight: 16, fontWeight: "600" },
});
