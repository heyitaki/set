import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { parseSeed } from "@trios/core";
import { getResult, personalBest } from "../../db";
import { bestDelta, formatScore, MODE_TITLES, playHref } from "../../modes";

/** Results after every solo mode: score, personal-best delta, Play again (spec UI/UX). */
export default function ResultsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data] = useState(() => {
    const r = getResult(id);
    return r && { best: personalBest(r.mode, r.id), r };
  });
  if (!data) return <Redirect href="/" />;
  const { best, r } = data;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: MODE_TITLES[r.mode] }} />
      <Text testID="result-score" style={styles.score}>
        {formatScore(r.mode, r)}
      </Text>
      <Text testID="result-delta" style={styles.line}>
        {bestDelta(r.mode, r, best)}
      </Text>
      <Text style={styles.line}>
        {r.meanMs === null
          ? `${r.misses} ${r.misses === 1 ? "miss" : "misses"}`
          : `${Math.round(r.meanMs)} ms per answer`}
      </Text>
      <Pressable
        testID="play-again"
        accessibilityRole="button"
        onPress={() => router.replace(playHref(r.mode, parseSeed(r.seed)?.targetMask))}
        style={styles.button}
      >
        <Text style={styles.buttonText}>Play again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: "#222", borderRadius: 12, marginTop: 24, padding: 16 },
  buttonText: { color: "#fff", fontSize: 18, fontWeight: "600", textAlign: "center" },
  line: { fontSize: 18 },
  score: { fontSize: 48, fontVariant: ["tabular-nums"], fontWeight: "700" },
  screen: { alignItems: "center", flex: 1, gap: 8, justifyContent: "center", padding: 24 },
});
