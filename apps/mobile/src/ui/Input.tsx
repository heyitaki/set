import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { useColors } from "./colors";
import { Icon } from "./Icon";
import { radius, space } from "./spacing";
import { typography } from "./type";

type InputProps = TextInputProps & { prefix?: string; search?: boolean };

export function Input({ prefix, search = false, style, ...props }: InputProps) {
  const colors = useColors();
  return (
    <View style={[styles.field, { backgroundColor: search ? colors.fill : colors.groupedCell }]}>
      {search && <Icon name="magnifyingglass" color={colors.secondaryLabel} />}
      {prefix && <Text style={[typography.body, { color: colors.secondaryLabel }]}>{prefix}</Text>}
      <TextInput
        placeholderTextColor={colors.secondaryLabel}
        selectionColor={colors.label}
        {...props}
        style={[typography.body, styles.input, { color: colors.label }, style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    borderRadius: radius.cell,
    paddingHorizontal: space.lg,
  },
  input: { flex: 1, minWidth: 0, minHeight: 52, paddingVertical: space.md },
});
