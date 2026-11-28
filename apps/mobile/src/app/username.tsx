import { router, Stack } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { type Me, setUsername, useAccount } from "../account";
import { api, ApiError } from "../api";
import { formatDate } from "../dates";
import { Button, Input, Screen, space, typography, useColors } from "../ui";

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const RULES = "3-20 characters: letters, numbers, or _.";

function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return "No connection. Try again.";
  if (e.code === "username_taken") return "That username is taken.";
  if (e.code === "username_locked") {
    const until = (e.body as { until?: number }).until;
    return `You can change your username again on ${formatDate(until ?? 0)}.`;
  }
  if (e.code === "username_invalid") return RULES;
  return "Couldn't save the username. Try again.";
}

/** req 26: the first pick after sign-in, and later changes from Settings. */
export default function UsernameScreen() {
  const account = useAccount();
  const colors = useColors();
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
    <Screen contentContainerStyle={styles.screen}>
      {/* The first pick is required, so there is no way back from it. */}
      <Stack.Screen
        options={{ title: "Username", headerBackVisible: !firstPick, gestureEnabled: !firstPick }}
      />
      <Text style={[typography.footnote, { color: colors.secondaryLabel }]}>
        {firstPick ? "Pick a username your friends can find you by." : "Pick a new username."}
      </Text>
      {!firstPick && (
        <Text style={[typography.footnote, { color: colors.secondaryLabel }]}>
          You can change it once every 30 days.
        </Text>
      )}
      <Input
        testID="username-input"
        accessibilityLabel="Username"
        prefix="@"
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
        <Text testID="username-error" style={[typography.footnote, { color: colors.destructive }]}>
          {error}
        </Text>
      )}
      <Button testID="username-save" title="Save" disabled={busy} onPress={save} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { gap: space.md, padding: space.lg },
});
