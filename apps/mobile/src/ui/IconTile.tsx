import { useWindowDimensions, View } from "react-native";
import { Icon, type IconProps } from "./Icon";

/** A white SF Symbol on a rounded square of one card ink, as iOS Settings draws row icons. */
export function IconTile({
  name,
  color,
  size = 30,
}: {
  name: IconProps["name"];
  color: string;
  size?: number;
}) {
  const { fontScale } = useWindowDimensions();
  const side = size * Math.min(fontScale, 1.6);
  return (
    <View
      style={{
        width: side,
        height: side,
        borderRadius: side * 0.27,
        borderCurve: "continuous",
        backgroundColor: color,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={name} size={size * 0.57} color="#FFFFFF" weight="semibold" />
    </View>
  );
}
