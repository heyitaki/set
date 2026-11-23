import { CODE_ALPHABET } from "@trios/core";
import { Redirect, router, Stack } from "expo-router";
import { useState } from "react";
import { Button, StyleSheet, Text, TextInput, View } from "react-native";
import { useAccount } from "../account";
import { track } from "../analytics";
import { api } from "../api";

const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{4}$`);

/** Play with friends: create a room or join one by code (req 17). Sign-in required. */
export default function PlayScreen() {
  const account = useAccount();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // undefined: Firebase has not restored the session yet; redirecting now would drop the link.
  if (account === undefined) return null;
  if (!account) return <Redirect href="/sign-in" />;

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const room = await api<{ code: string }>("/rooms", { method: "POST" });
      track("room_created");
      router.push(`/r/${room.code}`);
    } catch {
      setError("Couldn't create a room. Check your connection.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: "Play with friends" }} />
      <Button testID="create-room" title="Create room" disabled={busy} onPress={create} />
      <Text style={styles.or}>or join with a code</Text>
      <TextInput
        testID="room-code-input"
        style={styles.input}
        value={code}
        onChangeText={(t) => setCode(t.toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={4}
        placeholder="CODE"
      />
      <Button
        testID="join-room"
        title="Join"
        disabled={!CODE_RE.test(code)}
        onPress={() => router.push(`/r/${code}`)}
      />
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  error: { color: "#c62828" },
  input: {
    borderColor: "#999",
    borderRadius: 8,
    borderWidth: 1,
    fontSize: 32,
    letterSpacing: 6,
    padding: 8,
    textAlign: "center",
    width: 160,
  },
  or: { color: "#666" },
  screen: { alignItems: "center", flex: 1, gap: 16, justifyContent: "center", padding: 24 },
});
