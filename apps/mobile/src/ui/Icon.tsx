import { SymbolView, type SFSymbol, type SymbolWeight } from "expo-symbols";
import { useColors } from "./colors";

export type IconProps = {
  name: SFSymbol;
  size?: number;
  color?: string;
  weight?: SymbolWeight;
};

export function Icon({ name, size = 20, color, weight = "medium" }: IconProps) {
  const colors = useColors();
  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={color ?? colors.label}
      weight={weight}
      type="monochrome"
      accessible={false}
    />
  );
}
