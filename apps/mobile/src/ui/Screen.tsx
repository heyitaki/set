import type { ReactNode } from "react";
import { ScrollView, View, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CardDrift } from "./CardDrift";
import { useColors } from "./colors";
import { space } from "./spacing";

// Lists and buttons past this width read as stretched on iPad; content centers instead.
const READABLE_WIDTH = 640;
const readable: ViewStyle = { width: "100%", maxWidth: READABLE_WIDTH, alignSelf: "center" };

export type ScreenProps = {
  children: ReactNode;
  plain?: boolean;
  testID?: string;
  contentContainerStyle?: StyleProp<ViewStyle>;
  footer?: ReactNode;
  /** Faint drifting cards behind the content, for the app's open, low-density screens. */
  backdrop?: boolean;
};

export function Screen({
  children,
  plain = false,
  testID,
  contentContainerStyle,
  footer,
  backdrop = false,
}: ScreenProps) {
  const colors = useColors();

  return (
    <View
      testID={testID}
      style={{ flex: 1, backgroundColor: plain ? colors.background : colors.groupedBackground }}
    >
      {backdrop && <CardDrift />}
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentContainerStyle={[
          readable,
          { gap: space.lg, paddingBottom: space.lg },
          contentContainerStyle,
        ]}
      >
        {children}
      </ScrollView>
      {footer && (
        <SafeAreaView
          edges={{ bottom: "maximum" }}
          style={[readable, { gap: space.md, padding: space.lg }]}
        >
          {footer}
        </SafeAreaView>
      )}
    </View>
  );
}
