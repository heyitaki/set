import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text } from "react-native";
import { api } from "../../../api";
import { challengeUrl } from "../../../links";

type Person = { uid: string; username: string | null };

/**
 * Req 15's friend picker plus share sheet: chosen friends get a "challenge received" push,
 * and Share link opens the system share sheet with the challenge URL.
 */
export default function SendChallenge() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [friends, setFriends] = useState<Person[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState("");

  useEffect(() => {
    api<{ friends: Person[] }>("/friends").then(
      (r) => setFriends(r.friends),
      () => setFriends([]),
    );
  }, []);

  const toggle = (uid: string) =>
    setChosen((s) => {
      const next = new Set(s);
      if (!next.delete(uid)) next.add(uid);
      return next;
    });
  const send = async () => {
    try {
      await api(`/challenges/${encodeURIComponent(id)}/send`, {
        body: { uids: [...chosen] },
        method: "POST",
      });
      setStatus(`Sent to ${chosen.size} ${chosen.size === 1 ? "friend" : "friends"}`);
      setChosen(new Set());
    } catch {
      setStatus("Couldn't send, try again");
    }
  };
  const url = challengeUrl(id);

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Send challenge" }} />
      {friends?.length === 0 && <Text style={styles.line}>No friends yet</Text>}
      {friends?.map((f) => (
        <Pressable
          key={f.uid}
          testID={`pick-${f.username}`}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: chosen.has(f.uid) }}
          onPress={() => toggle(f.uid)}
          style={[styles.row, chosen.has(f.uid) && styles.rowOn]}
        >
          <Text style={styles.line}>{f.username}</Text>
        </Pressable>
      ))}
      <Pressable
        testID="send-challenge"
        accessibilityRole="button"
        disabled={chosen.size === 0}
        onPress={send}
        style={[styles.button, chosen.size === 0 && styles.disabled]}
      >
        <Text style={styles.buttonText}>Send</Text>
      </Pressable>
      <Pressable
        testID="share-challenge"
        accessibilityRole="button"
        // iOS shows `url` as a link preview; Android only reads `message`.
        onPress={() => void Share.share(Platform.OS === "ios" ? { url } : { message: url })}
        style={styles.secondary}
      >
        <Text style={styles.line}>Share link</Text>
      </Pressable>
      {status !== "" && (
        <Text testID="send-status" style={styles.line}>
          {status}
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: "stretch", backgroundColor: "#222", borderRadius: 12, padding: 16 },
  buttonText: { color: "#fff", fontSize: 18, fontWeight: "600", textAlign: "center" },
  disabled: { opacity: 0.4 },
  line: { fontSize: 18, textAlign: "center" },
  row: { alignSelf: "stretch", borderRadius: 8, padding: 12 },
  rowOn: { backgroundColor: "#eef3ff" },
  screen: { gap: 12, padding: 24 },
  secondary: {
    alignSelf: "stretch",
    borderColor: "#222",
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
});
