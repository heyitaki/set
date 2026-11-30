import { Pressable, StyleSheet, Text, type PressableProps } from "react-native";
import { ACTION_INK, type Ink, useAccents } from "./accents";
import { useColors } from "./colors";
import { Icon, type IconProps } from "./Icon";
import { hitSlop, minTarget, radius, space } from "./spacing";
import { typography } from "./type";

export type ButtonProps = {
  title: string;
  onPress: NonNullable<PressableProps["onPress"]>;
  variant?: "primary" | "secondary" | "plain" | "destructive";
  size?: "regular" | "small";
  disabled?: boolean;
  icon?: IconProps["name"];
  testID?: string;
  accessibilityLabel?: string;
  inline?: boolean;
  /** The card ink for primary, secondary and plain; defaults to the action ink. */
  ink?: Ink;
};

/** A small button's side padding: what a layout gives up to line the button's title up with text. */
export const smallPadding = 14;

export function Button({
  title,
  onPress,
  variant = "primary",
  size = "regular",
  disabled = false,
  icon,
  testID,
  accessibilityLabel,
  inline = false,
  ink = ACTION_INK,
}: ButtonProps) {
  const colors = useColors();
  const accents = useAccents();
  // Primary is the ink filled; secondary the same ink tinted, as iOS's tinted button.
  const color =
    variant === "primary"
      ? "#FFFFFF"
      : variant === "destructive"
        ? colors.destructive
        : accents.text[ink];
  const backgroundColor =
    variant === "primary"
      ? accents.fill[ink]
      : variant === "secondary"
        ? accents.tint[ink]
        : "transparent";

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled }}
      hitSlop={hitSlop}
      style={({ pressed }) => [
        styles.button,
        size === "small" && styles.small,
        {
          alignSelf: inline ? "flex-start" : "stretch",
          backgroundColor,
          opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
        },
      ]}
    >
      {icon && <Icon name={icon} color={color} />}
      <Text
        style={[
          size === "small" ? styles.smallTitle : typography.headline,
          styles.title,
          { color },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    minWidth: minTarget,
    borderRadius: radius.control,
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
  },
  small: { minHeight: 32, paddingHorizontal: smallPadding, paddingVertical: space.xs },
  smallTitle: { ...typography.subheadline, fontWeight: typography.headline.fontWeight },
  title: { flexShrink: 1, textAlign: "center" },
});
