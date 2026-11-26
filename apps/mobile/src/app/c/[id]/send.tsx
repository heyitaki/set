import { Stack, useLocalSearchParams } from "expo-router";
import { Share, StyleSheet, View } from "react-native";
import { api } from "../../../api";
import { FriendPicker, sentTo } from "../../../components/FriendPicker";
import { challengeUrl } from "../../../links";
import { Button, Screen, space } from "../../../ui";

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
    <Screen contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Send challenge" }} />
      <FriendPicker testID="send-challenge" onSend={send} />
      <View style={styles.action}>
        <Button
          testID="share-challenge"
          title="Share link"
          variant="secondary"
          icon="square.and.arrow.up"
          onPress={() => void Share.share({ url })}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  action: { marginHorizontal: space.lg },
  screen: { paddingTop: space.lg },
});
