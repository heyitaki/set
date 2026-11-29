import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  FadeIn,
  ReduceMotion,
  useReducedMotion,
  withSpring,
} from "react-native-reanimated";
import { compareResults, parseSeed } from "@set/core";
import { createChallengeFromResult, openSend, requireSignIn } from "../../challenges";
import { getResult, personalBest } from "../../db";
import {
  bestDelta,
  formatScore,
  MODE_ICONS,
  MODE_INK,
  MODE_TITLES,
  playHref,
  plural,
} from "../../modes";
import {
  Button,
  Icon,
  IconTile,
  numeric,
  Screen,
  space,
  typography,
  useAccents,
  useColors,
} from "../../ui";

/**
 * Results after every solo mode: score, personal-best delta, Share as challenge, Play again
 * (spec UI/UX). The daily plays once a day, so it offers neither.
 */
export default function ResultsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data] = useState(() => {
    const r = getResult(id);
    return r && { best: personalBest(r.mode, r.id), r };
  });
  const [error, setError] = useState("");
  const colors = useColors();
  const accents = useAccents();
  const reduce = useReducedMotion();
  if (!data) return <Redirect href="/" />;
  const { best, r } = data;
  const newBest = best !== null && compareResults(r.mode, r, best) < 0;
  const scoreIn = () => {
    "worklet";
    return {
      initialValues: { transform: [{ scale: 0.9 }] },
      animations: { transform: [{ scale: withSpring(1, { damping: 18, stiffness: 300 }) }] },
    };
  };

  // Req 15: reuses this result's seed and enters it; the daily cannot be a challenge.
  const share = async () => {
    if (!requireSignIn()) return;
    setError("");
    try {
      openSend((await createChallengeFromResult(r)).id);
    } catch {
      setError("Couldn't create the challenge, try again");
    }
  };

  return (
    <Screen
      backdrop
      contentContainerStyle={styles.content}
      footer={
        r.mode !== "daily" && (
          <>
            {error !== "" && (
              <Text
                testID="result-error"
                style={[typography.footnote, styles.center, { color: colors.destructive }]}
              >
                {error}
              </Text>
            )}
            <Button
              testID="play-again"
              title="Play again"
              ink={MODE_INK[r.mode]}
              onPress={() => router.replace(playHref(r.mode, parseSeed(r.seed)?.targetMask))}
            />
            <Button
              testID="share-as-challenge"
              title="Share as challenge"
              variant="secondary"
              icon="square.and.arrow.up"
              onPress={share}
            />
            {r.challengeId && (
              <Button
                testID="result-leaderboard"
                title="Challenge leaderboard"
                variant="plain"
                onPress={() => router.push(`/c/${r.challengeId}`)}
              />
            )}
          </>
        )
      }
    >
      <Stack.Screen options={{ title: "", headerBackButtonDisplayMode: "minimal" }} />
      <View style={styles.hero}>
        <IconTile name={MODE_ICONS[r.mode]} color={accents.fill[MODE_INK[r.mode]]} size={56} />
      </View>
      <Text style={[typography.subheadline, styles.center, { color: colors.secondaryLabel }]}>
        {MODE_TITLES[r.mode]}
      </Text>
      <Animated.Text
        testID="result-score"
        entering={
          newBest && !reduce ? scoreIn : FadeIn.duration(180).reduceMotion(ReduceMotion.Never)
        }
        style={[
          typography.largeTitle,
          numeric,
          styles.score,
          { color: accents.text[MODE_INK[r.mode]] },
        ]}
      >
        {formatScore(r.mode, r)}
      </Animated.Text>
      <View style={styles.delta}>
        {newBest && <Icon name="checkmark.seal.fill" color={accents.text[MODE_INK[r.mode]]} />}
        <Text
          testID="result-delta"
          style={[typography.headline, styles.deltaText, { color: colors.label }]}
        >
          {bestDelta(r.mode, r, best)}
        </Text>
      </View>
      <Text style={[typography.body, styles.center, { color: colors.secondaryLabel }]}>
        {r.meanMs === null
          ? plural(r.misses, "miss", "misses")
          : `${Math.round(r.meanMs)} ms per answer`}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: "center" },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    padding: space.xl,
    gap: space.md,
  },
  delta: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: space.sm },
  deltaText: { flexShrink: 1, textAlign: "center" },
  hero: { alignItems: "center" },
  score: { fontSize: 56, lineHeight: 68, textAlign: "center" },
});
