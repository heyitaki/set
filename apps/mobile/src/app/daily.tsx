import { dailySeed } from "@set/core";
import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { useAccount } from "../account";
import { type Board, Leaderboard } from "../components/Leaderboard";
import { formatDate, formatTime } from "../dates";
import { firstResult, hasPlayed, serverRows } from "../db";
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

  const rows = uid === null ? null : serverRows(uid);
  const at = now.getTime();
  const [answered, setAnswered] = useState<{ at: number; seed: string; rows: typeof rows } | null>(
    null,
  );
  const onLoad = useCallback(
    (board: Board | null) => {
      // Use the request's map so a late reply after deletion only writes to the detached map.
      if (board) rows?.set(seed, board.me);

      // A fresh object redraws the row even for another reply to the same refresh.
      setAnswered({ at, seed, rows });
    },
    [at, seed, rows],
  );
  const mine = rows?.get(seed);
  // The server's row is the first attempt the leaderboard counts, so it wins over a local game.
  const result = mine ?? firstResult(seed, uid);
  const done = result !== null || hasPlayed(seed, uid);
  // Signed in, Play waits for the server's answer, so a daily played elsewhere stays unplayable.
  const canPlay =
    !done &&
    (account === null || (answered?.at === at && answered.seed === seed && answered.rows === rows));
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
