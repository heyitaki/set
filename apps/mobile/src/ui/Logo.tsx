import { SvgXml } from "react-native-svg";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { logoSvg, MARK_ASPECT } from "./logoMark";

/**
 * The Set mark in the chosen theme: the capsule in its green ink, eyes in its card white and
 * text ink. No backdrop, so it peeks over whatever surface it sits on, light or dark.
 */
export function Logo({ size }: { size: number }) {
  const { colors: inks, card, text } = themeById(useSettings().theme);
  return (
    <SvgXml
      xml={logoSvg({ body: inks[1], eye: card, face: text })}
      width={size * MARK_ASPECT}
      height={size}
      accessible={false}
    />
  );
}
