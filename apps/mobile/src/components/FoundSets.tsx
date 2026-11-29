import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  FadeIn,
  ReduceMotion,
  useReducedMotion,
  withSpring,
} from "react-native-reanimated";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { space, useAccents, useColors } from "../ui";
import { CARD_RATIO, Card } from "./Card";

export function FoundSets({ sets, count }: { sets: number[][]; count: number }) {
  const settings = useSettings();
  const theme = themeById(settings.theme);
  const colors = useColors();
  const accents = useAccents();
  const reduce = useReducedMotion();
  const available = useWindowDimensions().width - 2 * space.md;
  const cardW = Math.min(32, ((available - (count - 1) * 6) / count - 12) / 3);
  const scaleIn = () => {
    "worklet";
    return {
      initialValues: { transform: [{ scale: 0.85 }] },
      animations: { transform: [{ scale: withSpring(1, { damping: 18, stiffness: 420 }) }] },
    };
  };
  return (
    // Display only, and it sits against the board's bottom row: a touch here is a finger that landed
    // just below a card, so it passes through to that card's hitSlop.
    <View testID="found-sets" pointerEvents="none" style={styles.row}>
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          style={[
            styles.slot,
            {
              width: cardW * 3 + 12,
              height: cardW * CARD_RATIO + 8,
              borderColor: sets[index] ? accents.text[1] : colors.separator,
            },
          ]}
        >
          {sets[index] && (
            <Animated.View
              entering={reduce ? FadeIn.duration(120).reduceMotion(ReduceMotion.Never) : scaleIn}
              style={styles.cards}
            >
              {sets[index].map((id) => (
                <Card key={id} id={id} testID={`found-card-${id}`} theme={theme} width={cardW} />
              ))}
            </Animated.View>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { flexDirection: "row", gap: 2 },
  row: {
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  slot: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
});
