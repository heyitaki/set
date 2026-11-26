import type { ReactNode } from "react";
import { View, useWindowDimensions } from "react-native";
import {
  SafeAreaProvider,
  initialWindowMetrics,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useColors } from "../ui";

function Content({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  return (
    <View
      style={{ flex: 1, backgroundColor: colors.groupedBackground, paddingBottom: insets.bottom }}
    >
      {children}
    </View>
  );
}

export function GameSurface({ children }: { children: ReactNode }) {
  const window = useWindowDimensions();
  return (
    <SafeAreaProvider
      initialMetrics={
        initialWindowMetrics ?? {
          frame: { x: 0, y: 0, width: window.width, height: window.height },
          insets: { top: 0, bottom: 0, left: 0, right: 0 },
        }
      }
    >
      <Content>{children}</Content>
    </SafeAreaProvider>
  );
}
