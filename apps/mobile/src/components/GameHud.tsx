import { router } from "expo-router";
import { type ReactNode, useContext, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { preloadFeedback } from "../feedback";
import { formatMs } from "../modes";
import { Icon, numeric, space, typography, useColors } from "../ui";
import { BoardWidthContext } from "./GameSurface";

type Props = {
  status: string;
  statusTestID?: string;
  /** Omitted: a local clock from mount (drills). Null: no clock (a rejoined room game would restart it). */
  clock?: string | null;
  notice?: ReactNode;
};

// Both readouts cap Dynamic Type so the stack fits an ear, and shrink rather than wrap.
const readout = {
  maxFontSizeMultiplier: 1.3,
  numberOfLines: 1,
  adjustsFontSizeToFit: true,
} as const;

function Clock({ value }: { value?: string }) {
  const colors = useColors();
  const [start] = useState(() => performance.now());
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (value !== undefined) return;
    const timer = setInterval(() => setElapsed(performance.now() - start), 100);
    return () => clearInterval(timer);
  }, [start, value]);
  return (
    <Text testID="game-clock" {...readout} style={[styles.clock, numeric, { color: colors.label }]}>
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
  const ears = insets.top >= 59;

  // The Dynamic Island is about 126 pt wide on every iPhone that has one; each ear gets the rest.
  const earWidth = (width - 126) / 2 - space.sm;
  // Island phones' screen corner radius roughly equals the top inset (55-62pt). The close button
  // and the readouts, centered on the island, clear that curve by about 6pt from 0.4 of it.
  const earEdge = insets.top * 0.4;
  const height = ears ? insets.top : insets.top + space.sm + 44;
  useEffect(preloadFeedback, []);

  return (
    <View style={{ height, zIndex: 2 }}>
      <View
        style={[
          styles.row,
          ears
            ? { height: insets.top, paddingHorizontal: earEdge }
            : {
                top: insets.top + space.sm,
                height: 44,
                left: hudInset,
                right: hudInset,
              },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={(44 - CLOSE) / 2}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          style={({ pressed }) => [
            styles.close,
            { backgroundColor: pressed ? colors.tertiaryLabel : colors.fill },
          ]}
        >
          <Icon
            name="xmark"
            size={12}
            weight="bold"
            color={colors.secondaryLabel}
            maxFontSizeMultiplier={1.3}
          />
        </Pressable>
        {/* The clock over the counter, right aligned; without a clock the counter takes its
            place and style. The stack is taller than the button, so its top corner sits nearer
            the screen's curve; another 0.1 of the inset keeps the same clearance. */}
        <View
          style={[
            styles.readouts,
            ears && { maxWidth: earWidth - earEdge * 1.25, marginRight: earEdge * 0.25 },
          ]}
        >
          {clock !== null && <Clock value={clock} />}
          <Text
            testID={statusTestID}
            {...readout}
            minimumFontScale={0.8}
            style={[
              clock === null ? styles.clock : styles.status,
              numeric,
              { color: clock === null ? colors.label : colors.secondaryLabel },
            ]}
          >
            {status}
          </Text>
        </View>
      </View>
      {notice && (
        <View pointerEvents="box-none" style={[styles.notice, { top: height + space.sm }]}>
          {notice}
        </View>
      )}
    </View>
  );
}

/** The close button's diameter: the system close button's size, with hit slop to 44pt. */
const CLOSE = 30;

const styles = StyleSheet.create({
  // Tight leading keeps the two-line stack within an island ear's height.
  clock: { ...typography.headline, lineHeight: 20, textAlign: "right" },
  close: {
    width: CLOSE,
    height: CLOSE,
    borderRadius: CLOSE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  notice: {
    position: "absolute",
    left: space.md,
    right: space.md,
    alignItems: "center",
    gap: space.xs,
  },
  readouts: { flexShrink: 1, alignItems: "flex-end" },
  row: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  status: { ...typography.footnote, lineHeight: 16, fontWeight: "600", textAlign: "right" },
});
