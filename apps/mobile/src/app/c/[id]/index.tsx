import type { Mode } from "@trios/core";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { track } from "../../../analytics";
import { api, ApiError } from "../../../api";
import { openSend, requireSignIn } from "../../../challenges";
import { Leaderboard } from "../../../components/Leaderboard";
import { isMode, MODE_TITLES } from "../../../modes";

type Info = { creator: string | null; id: string; mode: Mode; seed: string; url: string };

/** A challenge link (req 15): anyone, guests included, plays its exact seed. */
export default function ChallengeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [info, setInfo] = useState<Info | "missing" | "error" | null>(null);

  useEffect(() => {
    let live = true;
    api<Info>(`/challenges/${encodeURIComponent(id)}`, { anonymous: true }).then(
      (c) => {
        if (!live) return;
        const ok = isMode(c.mode) && c.mode !== "daily";
        if (ok) track("challenge_opened", { mode: c.mode });
        setInfo(ok ? c : "missing");
      },
      (e) => live && setInfo(e instanceof ApiError && e.status === 404 ? "missing" : "error"),
    );
    return () => {
      live = false;
    };
  }, [id]);

  if (info === null) return <ActivityIndicator style={styles.center} />;
  if (info === "missing" || info === "error") {
    return (
      <Text testID="challenge-error" style={[styles.line, styles.center]}>
        {info === "missing" ? "No challenge with that link" : "Couldn't load the challenge"}
      </Text>
    );
  }
  const play = () =>
    router.push(
      `/solo/${info.mode}?seed=${encodeURIComponent(info.seed)}&challenge=${encodeURIComponent(info.id)}`,
    );
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Challenge" }} />
      <Text testID="challenge-mode" style={styles.title}>
        {MODE_TITLES[info.mode]}
      </Text>
      {info.creator && <Text style={styles.line}>From {info.creator}</Text>}
      <Pressable
        testID="challenge-play"
        accessibilityRole="button"
        onPress={play}
        style={styles.button}
      >
        <Text style={styles.buttonText}>Play</Text>
      </Pressable>
      <Pressable
        testID="challenge-send"
        accessibilityRole="button"
        onPress={() => requireSignIn() && openSend(info.id)}
        style={styles.secondary}
      >
        <Text style={styles.line}>Send to friends</Text>
      </Pressable>
      <Leaderboard
        mode={info.mode}
        path={`/challenges/${encodeURIComponent(info.id)}/leaderboard`}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: "stretch", backgroundColor: "#222", borderRadius: 12, padding: 16 },
  buttonText: { color: "#fff", fontSize: 18, fontWeight: "600", textAlign: "center" },
  center: { flex: 1, padding: 24, textAlign: "center", textAlignVertical: "center" },
  line: { fontSize: 18, textAlign: "center" },
  screen: { alignItems: "center", gap: 12, padding: 24 },
  secondary: {
    alignSelf: "stretch",
    borderColor: "#222",
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  title: { fontSize: 32, fontWeight: "700" },
});
