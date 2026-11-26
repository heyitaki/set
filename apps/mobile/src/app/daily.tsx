import { dailySeed } from "@set/core";
import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { Leaderboard } from "../components/Leaderboard";
import { hasPlayed } from "../db";
import { MODE_ICONS, MODE_INK } from "../modes";
import { Button, IconTile, numeric, Screen, space, typography, useAccents, useColors } from "../ui";

/** Req 14: today's UTC find-all board, the same for everyone, and its leaderboard. */
export default function DailyScreen() {
  const colors = useColors();
  const accents = useAccents();
  const [seed, setSeed] = useState(() => dailySeed(new Date()));
  const [done, setDone] = useState(false);
  // Re-read the UTC date and status on focus, foregrounding, and Play: returning from a finished
  // daily shows it as done, and across midnight the screen never shows yesterday while Play
  // starts today's board.
  const refresh = useCallback(() => {
    const today = dailySeed(new Date());
    setSeed(today);
    setDone(hasPlayed(today));
  }, []);
  useFocusEffect(refresh);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "active" && refresh());
    return () => sub.remove();
  }, [refresh]);

  return (
    <Screen backdrop contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Daily" }} />
      <View style={styles.summary}>
        <View style={styles.hero}>
          <IconTile name={MODE_ICONS.daily} color={accents.fill[MODE_INK.daily]} size={72} />
        </View>
        <Text style={[typography.title1, numeric, styles.center, { color: colors.label }]}>
          {seed.slice("daily:".length)} UTC
        </Text>
        <Text
          testID="daily-status"
          style={[typography.body, styles.center, { color: colors.secondaryLabel }]}
        >
          {done ? "Done today" : "Not played yet"}
        </Text>
      </View>
      <View style={styles.action}>
        <Button
          testID="daily-play"
          title={done ? "Play again" : "Play"}
          onPress={() => {
            refresh();
            router.push("/solo/daily");
          }}
        />
      </View>
      <Leaderboard mode="daily" path={`/daily/${seed.slice("daily:".length)}/leaderboard`} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  action: { marginHorizontal: space.lg },
  center: { textAlign: "center" },
  hero: { alignItems: "center", marginBottom: space.sm },
  screen: { paddingTop: space.xxl, gap: space.xxl },
  summary: { marginHorizontal: space.lg, gap: space.sm },
});
