import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { requireSignIn } from "../../challenges";
import { addFriend } from "../../friends";

/** A profile link `/u/<username>` (req 28): send that player a friend request. */
export default function ProfileLink() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const [status, setStatus] = useState("");
  const add = async () => {
    if (requireSignIn()) setStatus(await addFriend(username));
  };
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: "Player" }} />
      <Text testID="profile-username" style={styles.name}>
        {username}
      </Text>
      <Pressable testID="add-friend" accessibilityRole="button" onPress={add} style={styles.button}>
        <Text style={styles.buttonText}>Add friend</Text>
      </Pressable>
      {status !== "" && (
        <Text testID="add-friend-status" style={styles.line}>
          {status}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: "#222", borderRadius: 12, padding: 16 },
  buttonText: { color: "#fff", fontSize: 18, fontWeight: "600", textAlign: "center" },
  line: { fontSize: 18 },
  name: { fontSize: 32, fontWeight: "700" },
  screen: { alignItems: "center", flex: 1, gap: 16, justifyContent: "center", padding: 24 },
});
