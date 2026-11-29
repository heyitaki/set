import type { Mode, RankedResult } from "@set/core";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useAccount } from "../account";
import { api } from "../api";
import { formatScore } from "../modes";
import { onSynced } from "../sync";
import {
  ACTION_INK,
  ListSection,
  minTarget,
  numeric,
  radius,
  space,
  typography,
  useAccents,
  useColors,
} from "../ui";

export type Entry = RankedResult & { rank: number; uid: string; username: string | null };
/** The server's leaderboard reply: top 50, already ordered, plus the caller's own row. */
export type Board = { entries: Entry[]; me: Entry | null };

type Tab = "friends" | "global";

/**
 * Global and friends tabs for a daily or challenge leaderboard (reqs 14, 15, 28). `path` is
 * the leaderboard route; the server requires sign-in, so guests see a sign-in prompt. `onLoad`
 * gets each reply for the current `path` (null when it failed), never a late one for an earlier
 * path. Changing `reload` fetches a fresh reply.
 */
export function Leaderboard({
  mode,
  path,
  onLoad,
  reload,
}: {
  mode: Mode;
  path: string;
  onLoad?: (board: Board | null) => void;
  reload?: number;
}) {
  const account = useAccount();
  const colors = useColors();
  const accents = useAccents();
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
      (b) => {
        if (!live) return;
        setBoard(b);
        onLoad?.(b);
      },
      () => {
        if (!live) return;
        setBoard("error");
        onLoad?.(null);
      },
    );
    return () => {
      live = false;
    };
  }, [onLoad, path, reload, synced, tab, uid]);

  if (!uid) {
    return (
      <Link
        testID="leaderboard-sign-in"
        href="/sign-in"
        style={[typography.footnote, styles.note, { color: colors.secondaryLabel }]}
      >
        Sign in to see the leaderboard
      </Link>
    );
  }
  const meOutsideTop =
    board && board !== "error" && board.me && !board.entries.some((e) => e.uid === board.me!.uid);
  return (
    <View testID="leaderboard" style={styles.box}>
      <View style={[styles.tabs, { backgroundColor: colors.fill }]}>
        {(["global", "friends"] as const).map((t) => (
          <Pressable
            key={t}
            testID={`leaderboard-tab-${t}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            onPress={() => setTab(t)}
            style={({ pressed }) => [
              styles.tab,
              { opacity: pressed ? 0.6 : 1 },
              tab === t && { backgroundColor: accents.fill[ACTION_INK] },
            ]}
          >
            <Text
              style={[
                typography.subheadline,
                styles.tabText,
                tab === t
                  ? { color: "#FFFFFF", fontWeight: typography.headline.fontWeight }
                  : { color: colors.label },
              ]}
            >
              {t === "global" ? "Global" : "Friends"}
            </Text>
          </Pressable>
        ))}
      </View>
      {board === null ? (
        <ActivityIndicator size="small" color={colors.secondaryLabel} />
      ) : board === "error" ? (
        <Text style={[typography.footnote, styles.note, { color: colors.secondaryLabel }]}>
          Couldn't load the leaderboard
        </Text>
      ) : board.entries.length === 0 ? (
        <Text
          testID="leaderboard-empty"
          style={[typography.footnote, styles.note, { color: colors.secondaryLabel }]}
        >
          No entries yet
        </Text>
      ) : (
        <ListSection>
          {board.entries.map((e) => (
            <Row key={e.uid} entry={e} mode={mode} mine={e.uid === uid} />
          ))}
          {meOutsideTop && <Row entry={board.me!} mode={mode} mine />}
        </ListSection>
      )}
    </View>
  );
}

function Row({ entry, mode, mine }: { entry: Entry; mode: Mode; mine: boolean }) {
  const colors = useColors();
  const type = mine ? typography.headline : typography.body;
  return (
    <View testID={`leaderboard-row-${entry.rank}`} style={styles.row}>
      <Text style={[type, numeric, styles.rank, { color: colors.secondaryLabel }]}>
        {entry.rank}
      </Text>
      <Text style={[type, styles.name, { color: colors.label }]} numberOfLines={1}>
        {entry.username ?? "Deleted player"}
      </Text>
      <Text style={[type, numeric, styles.metric, { color: colors.label }]}>
        {formatScore(mode, entry)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: "stretch", gap: space.lg },
  metric: { flexShrink: 1, textAlign: "right" },
  name: { flex: 1 },
  note: { textAlign: "center", padding: space.lg },
  rank: { width: 32 },
  row: {
    minHeight: 52,
    alignItems: "center",
    flexDirection: "row",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  tab: {
    borderRadius: radius.control,
    flex: 1,
    minHeight: minTarget,
    padding: space.sm,
    justifyContent: "center",
  },
  tabText: { textAlign: "center" },
  tabs: {
    flexDirection: "row",
    borderRadius: radius.control,
    padding: space.xs,
    marginHorizontal: space.lg,
  },
});
