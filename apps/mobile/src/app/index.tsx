import { Link } from "expo-router";
import { Text, View } from "react-native";
import { APP_NAME } from "../config";
import { MODE_TITLES, SOLO_BOARD_MODES } from "../modes";

export default function Home() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
      <Text>{APP_NAME}</Text>
      {SOLO_BOARD_MODES.map((m) => (
        <Link key={m} testID={`play-${m}`} href={`/solo/${m}`}>
          {MODE_TITLES[m]}
        </Link>
      ))}
      <Link href="/settings">Settings</Link>
    </View>
  );
}
