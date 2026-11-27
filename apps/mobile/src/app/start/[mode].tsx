import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { createFreshChallenge, openSend, requireSignIn } from "../../challenges";
import { isMode, MODE_ICONS, MODE_INK, MODE_SUBTITLES, MODE_TITLES, playHref } from "../../modes";
import { Button, IconTile, Screen, space, typography, useAccents, useColors } from "../../ui";

/** A solo mode's start screen: Play, or "Challenge a friend" on a fresh seed (req 15). */
export default function StartScreen() {
  const { mode, mask } = useLocalSearchParams<{ mode: string; mask?: string }>();
  const [error, setError] = useState("");
  const colors = useColors();
  const accents = useAccents();
  if (!isMode(mode) || mode === "daily") return <Redirect href="/" />;
  const targetMask = mask === undefined ? undefined : Number(mask);

  const challenge = async () => {
    if (!requireSignIn()) return;
    setError("");
    try {
      const { id } = await createFreshChallenge(mode, targetMask);

      // Req 15: keep the challenge beneath the picker so back lets its creator play.
      router.replace(`/c/${id}`);
      openSend(id);
    } catch {
      setError("Couldn't create the challenge, try again");
    }
  };
  return (
    <Screen
      backdrop
      contentContainerStyle={styles.content}
      footer={
        <>
          {error !== "" && (
            <Text
              testID="start-error"
              style={[typography.footnote, styles.center, { color: colors.destructive }]}
            >
              {error}
            </Text>
          )}
          <Button
            testID="start-play"
            title="Play"
            ink={MODE_INK[mode]}
            onPress={() => router.replace(playHref(mode, targetMask))}
          />
          <Button
            testID="start-challenge"
            title="Challenge a friend"
            variant="secondary"
            icon="paperplane"
            onPress={challenge}
          />
        </>
      }
    >
      <Stack.Screen options={{ title: "", headerBackButtonDisplayMode: "minimal" }} />
      <View style={styles.hero}>
        <IconTile name={MODE_ICONS[mode]} color={accents.fill[MODE_INK[mode]]} size={72} />
      </View>
      <Text style={[typography.title1, styles.center, { color: colors.label }]}>
        {MODE_TITLES[mode]}
      </Text>
      <Text style={[typography.body, styles.center, { color: colors.secondaryLabel }]}>
        {MODE_SUBTITLES[mode]}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: "center" },
  hero: { alignItems: "center", marginBottom: space.sm },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    padding: space.xl,
    gap: space.md,
  },
});
