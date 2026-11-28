import { CODE_ALPHABET } from "@set/core";
import { Redirect, router, Stack } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useAccount } from "../account";
import { track } from "../analytics";
import { api } from "../api";
import {
  ACTION_INK,
  Button,
  IconTile,
  numeric,
  radius,
  Screen,
  space,
  typography,
  useAccents,
  useColors,
} from "../ui";

const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{4}$`);

/** Play with friends: create a room or join one by code (req 17). Sign-in required. */
export default function PlayScreen() {
  const account = useAccount();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const colors = useColors();
  const accents = useAccents();
  // undefined: Firebase has not restored the session yet; redirecting now would drop the link.
  if (account === undefined) return null;
  if (!account) return <Redirect href="/sign-in" />;

  const valid = CODE_RE.test(code);
  const join = () => router.push(`/r/${code}`);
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
    <Screen backdrop contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Play with friends" }} />
      <View style={styles.hero}>
        <IconTile name="person.2.fill" color={accents.fill[ACTION_INK]} size={72} />
      </View>
      <Button
        testID="create-room"
        title="Create room"
        icon="plus"
        disabled={busy}
        onPress={create}
      />
      <Text style={[typography.subheadline, styles.center, { color: colors.secondaryLabel }]}>
        or join with a code
      </Text>
      {/* Join sits beside the field, so the keyboard scroll that reveals the field reveals it too. */}
      <View style={styles.join}>
        <TextInput
          testID="room-code-input"
          accessibilityLabel="Room code"
          style={[
            typography.title1,
            numeric,
            styles.input,
            { backgroundColor: colors.groupedCell, color: colors.label },
          ]}
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          onSubmitEditing={() => valid && join()}
          returnKeyType="join"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={4}
          placeholder="CODE"
          placeholderTextColor={colors.tertiaryLabel}
          selectionColor={accents.text[ACTION_INK]}
        />
        <Button
          testID="join-room"
          title="Join"
          variant="secondary"
          disabled={!valid}
          onPress={join}
        />
      </View>
      {error && (
        <Text style={[typography.footnote, styles.center, { color: colors.destructive }]}>
          {error}
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: "center" },
  hero: { alignItems: "center" },
  input: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius.control,
    letterSpacing: 8,
    padding: space.lg,
    textAlign: "center",
  },
  join: { flexDirection: "row", gap: space.sm },
  screen: { flexGrow: 1, gap: space.xl, justifyContent: "center", padding: space.lg },
});
