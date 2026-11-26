import { ActivityIndicator, StyleSheet, Text } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { radius, space, typography, useColors } from "../ui";

export function GameToast({
  text,
  testID,
  busy = false,
}: {
  text: string;
  testID: string;
  busy?: boolean;
}) {
  const colors = useColors();
  return (
    <Animated.View
      pointerEvents="none"
      entering={FadeIn.duration(120).reduceMotion(ReduceMotion.Never)}
      exiting={FadeOut.duration(120).reduceMotion(ReduceMotion.Never)}
      style={[styles.capsule, { backgroundColor: colors.fill }]}
    >
      {busy && <ActivityIndicator size="small" color={colors.secondaryLabel} />}
      <Text testID={testID} style={[typography.footnote, { color: colors.label }]}>
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  capsule: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    borderRadius: radius.control,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
});
