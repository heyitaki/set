import { SymbolView, type SFSymbol, type SymbolWeight } from "expo-symbols";
import { useWindowDimensions } from "react-native";
import { useColors } from "./colors";

export type IconProps = {
  name: SFSymbol;
  size?: number;
  color?: string;
  weight?: SymbolWeight;
  maxFontSizeMultiplier?: number;
};

export function Icon({
  name,
  size = 20,
  color,
  weight = "medium",
  maxFontSizeMultiplier = 1.6,
}: IconProps) {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  return (
    <SymbolView
      name={name}
      size={size * Math.min(fontScale, maxFontSizeMultiplier)}
      tintColor={color ?? colors.label}
      weight={weight}
      type="monochrome"
      accessible={false}
    />
  );
}
