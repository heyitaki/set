import { Link, Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { parseSeed } from "@trios/core";
import { createChallengeFromResult, openSend, requireSignIn } from "../../challenges";
import { getResult, personalBest } from "../../db";
import { bestDelta, formatScore, MODE_TITLES, playHref } from "../../modes";

/**
 * Results after every solo mode: score, personal-best delta, Share as challenge, Play again
 * (spec UI/UX).
 */
export default function ResultsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data] = useState(() => {
    const r = getResult(id);
    return r && { best: personalBest(r.mode, r.id), r };
  });
  const [error, setError] = useState("");
  if (!data) return <Redirect href="/" />;
  const { best, r } = data;

  // req 15: reuses this result's seed and enters it; the daily cannot be a challenge.
  const share = async () => {
    if (!requireSignIn()) return;
    setError("");
    try {
      openSend((await createChallengeFromResult(r.id)).id);
    } catch {
      setError("Couldn't create the challenge, try again");
    }
  };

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
      {r.challengeId && (
        <Link testID="result-leaderboard" href={`/c/${r.challengeId}`} style={styles.line}>
          Challenge leaderboard
        </Link>
      )}
      {r.mode !== "daily" && (
        <Pressable
          testID="share-as-challenge"
          accessibilityRole="button"
          onPress={share}
          style={styles.secondary}
        >
          <Text style={styles.line}>Share as challenge</Text>
        </Pressable>
      )}
      {error !== "" && (
        <Text testID="result-error" style={styles.line}>
          {error}
        </Text>
      )}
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
  secondary: { borderColor: "#222", borderRadius: 12, borderWidth: 1, marginTop: 24, padding: 14 },
  score: { fontSize: 48, fontVariant: ["tabular-nums"], fontWeight: "700" },
  screen: { alignItems: "center", flex: 1, gap: 8, justifyContent: "center", padding: 24 },
});
