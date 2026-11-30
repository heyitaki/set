import { Children, Fragment, isValidElement, type ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { smallPadding } from "./Button";
import { useColors } from "./colors";
import { Icon, type IconProps } from "./Icon";
import { IconTile } from "./IconTile";
import { radius, space } from "./spacing";
import { typography } from "./type";

const iconSize = 20;
// An icon with a `tint` sits white on a rounded tile of that color, as in iOS Settings.
const tileSize = 30;

export type ListSectionProps = {
  header?: string;
  /** Sets the header in this ink, semibold, for a section that belongs to one ink's family. */
  headerColor?: string;
  /** A small `Button` at the header's right end; it moves under the header when the two do not fit. */
  headerAccessory?: ReactNode;
  footer?: string;
  children: ReactNode;
};

export type ListRowProps = Omit<PressableProps, "children" | "style"> & {
  icon?: IconProps["name"];
  /** Draws the icon white on a tile of this color instead of plain secondary label. */
  tint?: string;
  title: string;
  subtitle?: string;
  value?: string;
  valueColor?: string;
  accessory?: ReactNode;
  chevron?: boolean;
  destructive?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** How far a row's icon, or its tile when it has a `tint`, pushes the row's text in. */
export const iconInset = (
  { icon, tint }: Pick<ListRowProps, "icon" | "tint">,
  fontScale: number,
) => (icon ? (tint ? tileSize : iconSize) * Math.min(fontScale, 1.6) + space.md : 0);

export function ListSection({
  header,
  headerColor,
  headerAccessory,
  footer,
  children,
}: ListSectionProps) {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  const rows = Children.toArray(children);
  const captionStyle = [typography.footnote, styles.caption, { color: colors.secondaryLabel }];
  const headerText = header && (
    <Text
      style={[
        captionStyle,
        headerColor ? [typography.subheadline, { color: headerColor, fontWeight: "600" }] : null,
        headerAccessory ? styles.headerText : null,
      ]}
    >
      {header}
    </Text>
  );

  return (
    <View style={styles.section}>
      {headerAccessory ? (
        <View style={styles.header}>
          {headerText}
          {headerAccessory}
        </View>
      ) : (
        headerText
      )}
      <View style={[styles.cells, { backgroundColor: colors.groupedCell }]}>
        {rows.map((row, index) => (
          <Fragment key={isValidElement(row) ? row.key : index}>
            {row}
            {index < rows.length - 1 && (
              <View
                style={[
                  styles.separator,
                  {
                    backgroundColor: colors.separator,
                    marginStart:
                      space.lg +
                      (isValidElement<ListRowProps>(row) ? iconInset(row.props, fontScale) : 0),
                  },
                ]}
              />
            )}
          </Fragment>
        ))}
      </View>
      {footer && <Text style={captionStyle}>{footer}</Text>}
    </View>
  );
}

export function ListRow({
  icon,
  tint,
  title,
  subtitle,
  value,
  valueColor,
  accessory,
  chevron = false,
  onPress,
  destructive = false,
  disabled = false,
  style,
  ...props
}: ListRowProps) {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  const content = (
    <>
      <View style={styles.leading}>
        {icon && tint && (
          <View style={styles.tile}>
            <IconTile name={icon} color={tint} size={tileSize} />
          </View>
        )}
        {icon && !tint && (
          <View
            style={{ height: typography.body.lineHeight * fontScale, justifyContent: "center" }}
          >
            <Icon name={icon} size={iconSize} color={colors.secondaryLabel} />
          </View>
        )}
        <View style={styles.text}>
          <Text
            style={[typography.body, { color: destructive ? colors.destructive : colors.label }]}
          >
            {title}
          </Text>
          {subtitle && (
            <Text style={[typography.subheadline, { color: colors.secondaryLabel }]}>
              {subtitle}
            </Text>
          )}
        </View>
      </View>
      {value && (
        <Text
          style={[typography.body, styles.value, { color: valueColor ?? colors.secondaryLabel }]}
        >
          {value}
        </Text>
      )}
      {accessory}
      {chevron && <Icon name="chevron.right" size={14} color={colors.tertiaryLabel} />}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        {...props}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: pressed ? colors.tertiaryFill : "transparent",
            opacity: disabled ? 0.35 : 1,
          },
          style,
        ]}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View {...props} style={[styles.row, style]}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  caption: { marginHorizontal: space.lg },
  cells: { borderRadius: radius.cell, overflow: "hidden" },
  // Gives up the accessory's side padding, so the button's title ends where the cells' text does,
  // and starts where the header does once it has moved under it.
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: space.lg - smallPadding,
  },
  // Shrinks, never grows: Yoga gives a lone child that does both a zero basis, so at large text
  // sizes it would collapse instead of wrapping. It has no end margin, so alone on its line it can
  // run 14pt past the caption inset; a margin would send the accessory under it at smaller sizes.
  headerText: { flexShrink: 1, marginHorizontal: 0, marginStart: smallPadding },
  leading: { flex: 1, flexDirection: "row", alignItems: "flex-start", gap: space.md },
  row: {
    minHeight: 52,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
  },
  section: { marginHorizontal: space.lg, gap: space.sm },
  separator: { height: StyleSheet.hairlineWidth },
  text: { flex: 1, alignSelf: "center" },
  tile: { alignSelf: "center" },
  value: { flexShrink: 1, textAlign: "right" },
});
