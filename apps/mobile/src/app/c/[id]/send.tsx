import { Stack, useLocalSearchParams } from "expo-router";
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text } from "react-native";
import { api } from "../../../api";
import { FriendPicker, sentTo } from "../../../components/FriendPicker";
import { challengeUrl } from "../../../links";

/**
 * Req 15's friend picker plus share sheet: chosen friends get a "challenge received" push,
 * and Share link opens the system share sheet with the challenge URL.
 */
export default function SendChallenge() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const send = async (uids: string[]) => {
    await api(`/challenges/${encodeURIComponent(id)}/send`, { body: { uids }, method: "POST" });
    return sentTo(uids.length);
  };
  const url = challengeUrl(id);

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Send challenge" }} />
      <FriendPicker testID="send-challenge" onSend={send} />
      <Pressable
        testID="share-challenge"
        accessibilityRole="button"
        // iOS shows `url` as a link preview; Android only reads `message`.
        onPress={() => void Share.share(Platform.OS === "ios" ? { url } : { message: url })}
        style={styles.secondary}
      >
        <Text style={styles.line}>Share link</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  line: { fontSize: 18, textAlign: "center" },
  screen: { gap: 12, padding: 24 },
  secondary: {
    alignSelf: "stretch",
    borderColor: "#222",
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
});
