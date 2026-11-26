import type { ReactNode } from "react";
import { ScrollView, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "./colors";
import { space } from "./spacing";

export type ScreenProps = {
  children: ReactNode;
  plain?: boolean;
  testID?: string;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

export function Screen({ children, plain = false, testID, contentContainerStyle }: ScreenProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      testID={testID}
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: plain ? colors.background : colors.groupedBackground }}
      contentContainerStyle={[
        { gap: space.lg, paddingBottom: insets.bottom },
        contentContainerStyle,
      ]}
    >
      {children}
    </ScrollView>
  );
}
