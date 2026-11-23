import { Link } from "expo-router";
import { Text, View } from "react-native";
import { APP_NAME } from "../config";

export default function Home() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
      <Text>{APP_NAME}</Text>
      <Link href="/settings">Settings</Link>
    </View>
  );
}
