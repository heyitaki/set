import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useAccount } from "../../account";

/** A room link (req 17). Multiplayer requires sign-in, so a guest goes to the sign-in screen. */
export default function RoomLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const account = useAccount();
  if (!account) return <Redirect href="/sign-in" />;
  // ponytail: shows the code only; the lobby (Task 20) joins the room from here.
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: "Room" }} />
      <Text testID="room-code" style={styles.code}>
        {code.toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  code: { fontSize: 40, fontWeight: "700", letterSpacing: 4 },
  screen: { alignItems: "center", flex: 1, justifyContent: "center" },
});
