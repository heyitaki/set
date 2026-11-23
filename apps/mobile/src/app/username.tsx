import { router, Stack } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { type Me, setUsername, useAccount } from "../account";
import { api, ApiError } from "../api";

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const RULES = "3-20 characters: letters, numbers, or _.";

function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return "No connection. Try again.";
  if (e.code === "username_taken") return "That username is taken.";
  if (e.code === "username_locked") {
    const until = (e.body as { until?: number }).until;
    return `You can change your username again on ${new Date(until ?? 0).toLocaleDateString()}.`;
  }
  if (e.code === "username_invalid") return RULES;
  return "Couldn't save the username. Try again.";
}

/** req 26: the first pick after sign-in, and later changes from Settings. */
export default function UsernameScreen() {
  const account = useAccount();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const firstPick = account?.username === null;

  const save = async () => {
    if (!account || busy) return;
    if (!USERNAME_RE.test(value)) return setError(RULES);
    setBusy(true);
    setError(null);
    try {
      const me = await api<Me>("/me/username", {
        body: { username: value },
        method: "PUT",
        uid: account.uid,
      });
      setUsername(account.uid, me.username ?? value);
      if (router.canGoBack()) router.back();
      else router.replace("/");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      {/* The first pick is required, so there is no way back from it. */}
      <Stack.Screen
        options={{ title: "Username", headerBackVisible: !firstPick, gestureEnabled: !firstPick }}
      />
      <Text style={styles.prompt}>
        {firstPick ? "Pick a username your friends can find you by." : "Pick a new username."}
      </Text>
      {!firstPick && <Text style={styles.hint}>You can change it once every 30 days.</Text>}
      <TextInput
        testID="username-input"
        style={styles.input}
        placeholder={account?.username ?? "username"}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={20}
        value={value}
        // Input is lowercased before validation (req 26).
        onChangeText={(t) => setValue(t.toLowerCase())}
        onSubmitEditing={save}
      />
      {error && (
        <Text testID="username-error" style={styles.error}>
          {error}
        </Text>
      )}
      <Pressable
        testID="username-save"
        accessibilityRole="button"
        onPress={save}
        style={styles.button}
      >
        <Text style={styles.buttonText}>Save</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: "center", backgroundColor: "#3a5bd9", borderRadius: 10, padding: 12 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  error: { color: "#c62828", fontSize: 15 },
  hint: { color: "#6b7280" },
  input: { borderColor: "#d7dbe3", borderRadius: 10, borderWidth: 1, fontSize: 16, padding: 12 },
  prompt: { fontSize: 17 },
  screen: { gap: 12, padding: 16 },
});
