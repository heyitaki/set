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
    <Text
      testID="game-clock"
      maxFontSizeMultiplier={1.3}
      numberOfLines={1}
      adjustsFontSizeToFit
      style={[typography.headline, numeric, { color: colors.label }]}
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
  const ears = insets.top >= 59;

  // The Dynamic Island is about 126 pt wide on every iPhone that has one; each ear gets the rest.
  const earWidth = (width - 126) / 2 - space.sm;
  // Island phones' screen corner radius roughly equals the top inset (55-62pt). The round close
  // button and the clock, centered on the island, clear that curve by about 6pt from 0.4 of it.
  const earEdge = insets.top * 0.4;
  const height = ears ? insets.top : insets.top + space.sm + 44;
  useEffect(preloadFeedback, []);

  return (
    <View style={{ height, zIndex: 2 }}>
      <View
        style={[
          styles.row,
          ears
            ? { height: insets.top }
            : {
                top: insets.top + space.sm,
                height: 44,
                left: hudInset,
                right: hudInset,
              },
        ]}
      >
        <View style={[styles.left, ears && { width: earWidth, paddingLeft: earEdge }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={4}
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            style={({ pressed }) => [
              styles.close,
              { backgroundColor: colors.fill, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Icon name="xmark" size={15} weight="semibold" maxFontSizeMultiplier={1.3} />
          </Pressable>
          <Text
            testID={statusTestID}
            maxFontSizeMultiplier={1.3}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={[
              typography.subheadline,
              numeric,
              styles.status,
              { color: colors.secondaryLabel },
            ]}
          >
            {status}
          </Text>
        </View>
        <View
          style={ears ? [styles.rightEar, { width: earWidth, paddingRight: earEdge }] : undefined}
        >
          {clock !== null && <Clock value={clock} />}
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

const styles = StyleSheet.create({
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  left: { flexDirection: "row", alignItems: "center", gap: space.xs, flexShrink: 1 },
  notice: {
    position: "absolute",
    left: space.md,
    right: space.md,
    alignItems: "center",
    gap: space.xs,
  },
  rightEar: { alignItems: "flex-end" },
  row: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  status: { flexShrink: 1 },
});
