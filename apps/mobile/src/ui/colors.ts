import { useColorScheme } from "react-native";

export const LIGHT = {
  background: "#FFFFFF",
  groupedBackground: "#F2F2F7",
  groupedCell: "#FFFFFF",
  label: "#000000",
  secondaryLabel: "rgba(60, 60, 67, 0.6)",
  /** Secondary gray for small in-game text and the Settings version line: 4.5:1 on groupedBackground, which secondaryLabel misses in light mode. */
  hudSecondaryLabel: "#6A6A70",
  tertiaryLabel: "rgba(60, 60, 67, 0.3)",
  separator: "#C6C6C8",
  fill: "rgba(120, 120, 128, 0.16)",
  tertiaryFill: "rgba(118, 118, 128, 0.12)",
  destructive: "#FF383C",
  primary: "#000000",
  onPrimary: "#FFFFFF",
};

export type Colors = typeof LIGHT;

export const DARK: Colors = {
  background: "#000000",
  groupedBackground: "#000000",
  groupedCell: "#1C1C1E",
  label: "#FFFFFF",
  secondaryLabel: "rgba(235, 235, 245, 0.6)",
  hudSecondaryLabel: "#8D8D93",
  tertiaryLabel: "rgba(235, 235, 245, 0.3)",
  separator: "#38383A",
  fill: "rgba(120, 120, 128, 0.32)",
  tertiaryFill: "rgba(118, 118, 128, 0.24)",
  destructive: "#FF4245",
  primary: "#FFFFFF",
  onPrimary: "#000000",
};

export function useColors(): Colors {
  return useColorScheme() === "dark" ? DARK : LIGHT;
}
