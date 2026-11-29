import { StyleSheet, Text, View } from "react-native";
import { APP_NAME } from "../config";
import { useAppActive } from "../clock";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { Logo, space, typography } from "../ui";
import { iconField } from "../ui/logoMark";

// The home header's lockup (34pt mark beside the 34pt title), scaled up to fill the cover.
const SIZE = 56;

/**
 * Hides a solo game while the app is not active: the logo and name on the app icon's field, in the
 * chosen card theme and the same in both schemes, so the name takes the theme's dark text ink
 * rather than the scheme's label color. It appears and lifts with no animation: a fade would leave
 * the board showing in the first frames of the app switcher. It subscribes itself, so a pause
 * re-renders only the cover, not the game under it, on the frame that has to beat the snapshot.
 */
export function PauseCover() {
  const active = useAppActive();
  const { colors: inks, card, text } = themeById(useSettings().theme);
  if (active) return null;
  return (
    <View
      testID="pause-cover"
      accessible
      accessibilityViewIsModal
      accessibilityLabel="Paused"
      style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: iconField(inks[1], card) }]}
    >
      <Logo size={SIZE} />
      {/* Fixed size: Dynamic Type would break the lockup's proportions, and VoiceOver reads "Paused". */}
      <Text allowFontScaling={false} style={[typography.largeTitle, styles.name, { color: text }]}>
        {APP_NAME}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  name: { fontSize: SIZE, lineHeight: SIZE * 1.2, marginStart: space.md },
});
