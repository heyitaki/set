import { Pressable, StyleSheet, Text, type PressableProps } from "react-native";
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
};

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
}: ButtonProps) {
  const colors = useColors();
  const color =
    variant === "primary"
      ? colors.onPrimary
      : variant === "destructive"
        ? colors.destructive
        : colors.label;
  const backgroundColor =
    variant === "primary" ? colors.primary : variant === "secondary" ? colors.fill : "transparent";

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
  small: { minHeight: 32, paddingHorizontal: 14, paddingVertical: space.xs },
  smallTitle: { ...typography.subheadline, fontWeight: typography.headline.fontWeight },
  title: { flexShrink: 1, textAlign: "center" },
});
