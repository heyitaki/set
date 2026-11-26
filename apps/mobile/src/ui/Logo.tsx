import { SvgXml } from "react-native-svg";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { useColors } from "./colors";
import { logoSvg } from "./logoMark";

/**
 * The Set mark in the chosen theme's inks and shapes. `background` is the surface behind it
 * (default: the grouped background), which each symbol is punched out in.
 */
export function Logo({ size, background }: { size: number; background?: string }) {
  const colors = useColors();
  const { colors: inks, shapes } = themeById(useSettings().theme);
  return (
    <SvgXml
      xml={logoSvg(inks, shapes, background ?? colors.groupedBackground)}
      width={size * 1.25}
      height={size}
      accessible={false}
    />
  );
}
