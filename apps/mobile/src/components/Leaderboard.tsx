import type { Mode, RankedResult } from "@trios/core";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useAccount } from "../account";
import { api } from "../api";
import { formatScore } from "../modes";
import { onSynced } from "../sync";

export type Entry = RankedResult & { rank: number; uid: string; username: string | null };
/** The server's leaderboard reply: top 50, already ordered, plus the caller's own row. */
export type Board = { entries: Entry[]; me: Entry | null };

type Tab = "friends" | "global";

/**
 * Global and friends tabs for a daily or challenge leaderboard (reqs 14, 15, 28). `path` is
 * the leaderboard route; the server requires sign-in, so guests see a sign-in prompt.
 */
export function Leaderboard({ mode, path }: { mode: Mode; path: string }) {
  const account = useAccount();
  const [tab, setTab] = useState<Tab>("global");
  const [board, setBoard] = useState<Board | "error" | null>(null);
  const uid = account?.uid;
  // Bumped when an upload lands, so the player's own new entry shows without a remount.
  const [synced, setSynced] = useState(0);
  useEffect(() => onSynced(() => setSynced((n) => n + 1)), []);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    setBoard(null);
    api<Board>(tab === "friends" ? `${path}?tab=friends` : path, { uid }).then(
      (b) => live && setBoard(b),
      () => live && setBoard("error"),
    );
    return () => {
      live = false;
    };
  }, [path, synced, tab, uid]);

  if (!uid) {
    return (
      <Link testID="leaderboard-sign-in" href="/sign-in" style={styles.note}>
        Sign in to see the leaderboard
      </Link>
    );
  }
  const meOutsideTop =
    board && board !== "error" && board.me && !board.entries.some((e) => e.uid === board.me!.uid);
  return (
    <View testID="leaderboard" style={styles.box}>
      <View style={styles.tabs}>
        {(["global", "friends"] as const).map((t) => (
          <Pressable
            key={t}
            testID={`leaderboard-tab-${t}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            onPress={() => setTab(t)}
            style={[styles.tab, tab === t && styles.tabOn]}
          >
            <Text style={styles.tabText}>{t === "global" ? "Global" : "Friends"}</Text>
          </Pressable>
        ))}
      </View>
      {board === null ? (
        <ActivityIndicator />
      ) : board === "error" ? (
        <Text style={styles.note}>Couldn't load the leaderboard</Text>
      ) : board.entries.length === 0 ? (
        <Text testID="leaderboard-empty" style={styles.note}>
          No entries yet
        </Text>
      ) : (
        <>
          {board.entries.map((e) => (
            <Row key={e.uid} entry={e} mode={mode} mine={e.uid === uid} />
          ))}
          {meOutsideTop && <Row entry={board.me!} mode={mode} mine />}
        </>
      )}
    </View>
  );
}

function Row({ entry, mode, mine }: { entry: Entry; mode: Mode; mine: boolean }) {
  return (
    <View testID={`leaderboard-row-${entry.rank}`} style={[styles.row, mine && styles.mine]}>
      <Text style={styles.rank}>{entry.rank}</Text>
      <Text style={styles.name} numberOfLines={1}>
        {entry.username ?? "Deleted player"}
      </Text>
      <Text style={styles.metric}>{formatScore(mode, entry)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: "stretch", gap: 4 },
  metric: { fontVariant: ["tabular-nums"], fontSize: 16 },
  mine: { backgroundColor: "#eef3ff" },
  name: { flex: 1, fontSize: 16 },
  note: { fontSize: 16, textAlign: "center" },
  rank: { fontVariant: ["tabular-nums"], fontSize: 16, width: 32 },
  row: { borderRadius: 8, flexDirection: "row", gap: 8, paddingHorizontal: 8, paddingVertical: 6 },
  tab: { borderRadius: 8, flex: 1, padding: 8 },
  tabOn: { backgroundColor: "#ddd" },
  tabText: { fontSize: 16, fontWeight: "600", textAlign: "center" },
  tabs: { flexDirection: "row", gap: 8, marginBottom: 4 },
});
