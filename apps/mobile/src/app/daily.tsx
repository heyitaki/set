import { dailySeed } from "@set/core";
import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { useAccount } from "../account";
import { type Board, type Entry, Leaderboard } from "../components/Leaderboard";
import { formatDate, formatTime } from "../dates";
import { firstResult, hasPlayed } from "../db";
import { formatScore, MODE_ICONS, MODE_INK, plural } from "../modes";
import { Button, IconTile, numeric, Screen, space, typography, useAccents, useColors } from "../ui";

/**
 * Req 14: today's UTC find-all board, the same for everyone, and its leaderboard. It plays once
 * a day: once the player has a game for it on this device, or their own row on the server's
 * leaderboard (a game on another device), the screen shows the result and no Play.
 */
export default function DailyScreen() {
  const colors = useColors();
  const accents = useAccents();
  const account = useAccount();
  const uid = account?.uid ?? null;
  const [now, setNow] = useState(() => new Date());
  const seed = dailySeed(now);
  // Re-read the date (and with it the local record) on focus, foregrounding, Play, and UTC
  // midnight: returning from a finished daily shows it as done, and the screen never shows
  // yesterday while Play starts today's board.
  const refresh = useCallback(() => setNow(new Date()), []);
  useFocusEffect(refresh);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "active" && refresh());
    return () => sub.remove();
  }, [refresh]);

  // The daily changes at UTC midnight, which is some other hour on the device's clock.
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  const deadline = next.getTime();
  useEffect(() => {
    const t = setTimeout(refresh, deadline - Date.now());
    return () => clearTimeout(t);
  }, [refresh, deadline]);

  // The server's answer for the signed-in player: their own row, or null when they have none
  // or the leaderboard failed. Only a reply for this day and account counts.
  const [server, setServer] = useState<{
    me: Entry | null;
    seed: string;
    uid: string | null;
    at: number;
  } | null>(null);
  const at = now.getTime();
  const onLoad = useCallback(
    (board: Board | null) =>
      setServer((previous) => ({
        me:
          board === null && previous?.seed === seed && previous.uid === uid
            ? previous.me
            : (board?.me ?? null),
        seed,
        uid,
        at,
      })),
    [seed, uid, at],
  );
  const answer = server?.seed === seed && server.uid === uid ? server : null;
  const mine = answer?.me ?? null;
  // The server's row is the first attempt the leaderboard counts, so it wins over a local game.
  const result = mine ?? firstResult(seed, uid);
  const done = result !== null || hasPlayed(seed, uid);
  // Signed in, Play waits for the server's answer, so a daily played elsewhere stays unplayable.
  const canPlay = !done && (account === null || answer?.at === at);
  return (
    <Screen backdrop contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Daily" }} />
      <View style={styles.summary}>
        <View style={styles.hero}>
          <IconTile name={MODE_ICONS.daily} color={accents.fill[MODE_INK.daily]} size={72} />
        </View>
        <Text style={[typography.title1, numeric, styles.center, { color: colors.label }]}>
          {formatDate(now)}
        </Text>
        {result && (
          <Text
            testID="daily-result"
            style={[
              typography.largeTitle,
              numeric,
              styles.center,
              { color: accents.text[MODE_INK.daily] },
            ]}
          >
            {formatScore("daily", result)}
          </Text>
        )}
        <Text
          testID="daily-status"
          style={[typography.body, styles.center, { color: colors.secondaryLabel }]}
        >
          {!done
            ? "Not played yet"
            : result
              ? `Done today, ${plural(result.misses, "miss", "misses")}`
              : "Done today"}
        </Text>
        <Text style={[typography.footnote, styles.center, { color: colors.secondaryLabel }]}>
          {`Next puzzle ${next.toDateString() === now.toDateString() ? "today" : "tomorrow"} at ${formatTime(next)}`}
        </Text>
      </View>
      {canPlay && (
        <View style={styles.action}>
          <Button
            testID="daily-play"
            title="Play"
            onPress={() => {
              refresh();
              router.push("/solo/daily");
            }}
          />
        </View>
      )}
      <Leaderboard
        mode="daily"
        path={`/daily/${seed.slice("daily:".length)}/leaderboard`}
        onLoad={onLoad}
        reload={at}
      />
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
