import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { createFreshChallenge, openSend, requireSignIn } from "../../challenges";
import { isMode, MODE_TITLES, playHref } from "../../modes";

/** A solo mode's start screen: Play, or "Challenge a friend" on a fresh seed (req 15). */
export default function StartScreen() {
  const { mode, mask } = useLocalSearchParams<{ mode: string; mask?: string }>();
  const [error, setError] = useState("");
  if (!isMode(mode) || mode === "daily") return <Redirect href="/" />;
  const targetMask = mask === undefined ? undefined : Number(mask);

  const challenge = async () => {
    if (!requireSignIn()) return;
    setError("");
    try {
      const { id } = await createFreshChallenge(mode, targetMask);
      // The challenge screen (Play, leaderboard) sits under the picker, so the creator can
      // play it for an entry (req 15) by going back.
      router.replace(`/c/${id}`);
      openSend(id);
    } catch {
      setError("Couldn't create the challenge, try again");
    }
  };
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: MODE_TITLES[mode] }} />
      <Pressable
        testID="start-play"
        accessibilityRole="button"
        onPress={() => router.replace(playHref(mode, targetMask))}
        style={styles.button}
      >
        <Text style={styles.buttonText}>Play</Text>
      </Pressable>
      <Pressable
        testID="start-challenge"
        accessibilityRole="button"
        onPress={challenge}
        style={styles.secondary}
      >
        <Text style={styles.line}>Challenge a friend</Text>
      </Pressable>
      {error !== "" && (
        <Text testID="start-error" style={styles.line}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: "stretch", backgroundColor: "#222", borderRadius: 12, padding: 16 },
  buttonText: { color: "#fff", fontSize: 18, fontWeight: "600", textAlign: "center" },
  line: { fontSize: 18, textAlign: "center" },
  screen: { alignItems: "center", flex: 1, gap: 16, justifyContent: "center", padding: 24 },
  secondary: {
    alignSelf: "stretch",
    borderColor: "#222",
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
});
