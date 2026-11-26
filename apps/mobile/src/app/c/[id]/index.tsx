import type { Mode } from "@set/core";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { track } from "../../../analytics";
import { api, ApiError } from "../../../api";
import { openSend, requireSignIn } from "../../../challenges";
import { Leaderboard } from "../../../components/Leaderboard";
import { isMode, MODE_TITLES } from "../../../modes";
import { Button, Screen, space, typography, useColors } from "../../../ui";

type Info = { creator: string | null; id: string; mode: Mode; seed: string; url: string };

/** A challenge link (req 15): anyone, guests included, plays its exact seed. */
export default function ChallengeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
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

  if (info === null || info === "missing" || info === "error") {
    return (
      <Screen contentContainerStyle={styles.center}>
        <Stack.Screen options={{ title: "Challenge" }} />
        {info === null ? (
          <ActivityIndicator color={colors.secondaryLabel} />
        ) : (
          <Text
            testID="challenge-error"
            style={[typography.body, styles.line, { color: colors.secondaryLabel }]}
          >
            {info === "missing" ? "No challenge with that link" : "Couldn't load the challenge"}
          </Text>
        )}
      </Screen>
    );
  }
  const play = () =>
    router.push(
      `/solo/${info.mode}?seed=${encodeURIComponent(info.seed)}&challenge=${encodeURIComponent(info.id)}`,
    );
  return (
    <Screen contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Challenge" }} />
      <View style={styles.intro}>
        {info.creator && (
          <Text style={[typography.subheadline, styles.line, { color: colors.secondaryLabel }]}>
            From {info.creator}
          </Text>
        )}
        <Text
          testID="challenge-mode"
          style={[typography.title1, styles.line, { color: colors.label }]}
        >
          {MODE_TITLES[info.mode]}
        </Text>
      </View>
      <View style={styles.actions}>
        <Button testID="challenge-play" title="Play" onPress={play} />
        <Button
          testID="challenge-send"
          title="Send to friends"
          variant="secondary"
          onPress={() => requireSignIn() && openSend(info.id)}
        />
      </View>
      <Leaderboard
        mode={info.mode}
        path={`/challenges/${encodeURIComponent(info.id)}/leaderboard`}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { marginHorizontal: space.lg, gap: space.md },
  center: { flexGrow: 1, justifyContent: "center", padding: space.xl },
  intro: { marginHorizontal: space.lg, gap: space.sm },
  line: { textAlign: "center" },
  screen: { paddingTop: space.xxl, gap: space.xl },
});
