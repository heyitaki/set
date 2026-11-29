import { StyleSheet, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { useAppActive } from "../clock";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { ICON_BOX, iconField, logoSvg } from "../ui/logoMark";

const TILE = 120;

/**
 * Hides a solo game while the app is not active, the app icon on its own field, in the chosen card
 * theme and the same in both schemes. It appears and lifts with no animation: a fade would leave
 * the board showing in the first frames of the app switcher. It subscribes itself, so a pause
 * re-renders only the cover, not the game under it, on the frame that has to beat the snapshot.
 */
export function PauseCover() {
  const active = useAppActive();
  const { colors: inks, card, text } = themeById(useSettings().theme);
  if (active) return null;
  const green = inks[1];
  const field = iconField(green, card);
  return (
    <View
      testID="pause-cover"
      accessible
      accessibilityViewIsModal
      accessibilityLabel="Paused"
      style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: field }]}
    >
      <View style={styles.tile}>
        <SvgXml
          xml={logoSvg({ body: green, eye: card, face: text }, ICON_BOX, field)}
          width={TILE}
          height={TILE}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { alignItems: "center", justifyContent: "center" },

  // The tile and the field share a color, so the shadow is the tile's only edge; without it the
  // character's flat-cropped base would float. The shadow draws outside the clip.
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: TILE * 0.225,
    borderCurve: "continuous",
    overflow: "hidden",
    boxShadow: "0 6px 20px rgba(0, 0, 0, 0.12)",
  },
});
