import { dailySeed } from "@trios/core";
import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { Leaderboard } from "../components/Leaderboard";
import { hasPlayed } from "../db";

/** Req 14: today's UTC find-all board, the same for everyone, and its leaderboard. */
export default function DailyScreen() {
  const [seed] = useState(() => dailySeed(new Date()));
  const [done, setDone] = useState(false);
  // Refresh on focus so returning from a finished daily shows it as done.
  useFocusEffect(useCallback(() => setDone(hasPlayed(seed)), [seed]));

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Daily" }} />
      <Text style={styles.date}>{seed.slice("daily:".length)} UTC</Text>
      <Text testID="daily-status" style={styles.line}>
        {done ? "Done today" : "Not played yet"}
      </Text>
      <Pressable
        testID="daily-play"
        accessibilityRole="button"
        onPress={() => router.push("/solo/daily")}
        style={styles.button}
      >
        <Text style={styles.buttonText}>{done ? "Play again" : "Play"}</Text>
      </Pressable>
      <Leaderboard mode="daily" path={`/daily/${seed.slice("daily:".length)}/leaderboard`} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: "#222", borderRadius: 12, marginVertical: 24, padding: 16 },
  buttonText: { color: "#fff", fontSize: 18, fontWeight: "600", textAlign: "center" },
  date: { fontSize: 32, fontVariant: ["tabular-nums"], fontWeight: "700" },
  line: { fontSize: 18 },
  screen: { alignItems: "center", gap: 8, padding: 24 },
});
