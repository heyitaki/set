import { CODE_ALPHABET } from "@trios/core";
import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Board } from "../../components/Board";
import { Card } from "../../components/Card";
import { IsSetDrill, ThirdCardDrill } from "../../components/Drill";
import { track } from "../../analytics";
import { currentUid } from "../../auth";
import { type LocalResult, saveResult } from "../../db";
import { useBoardGame } from "../../game/useBoardGame";
import { type BoardMode, formatMs, isMode, MODE_TITLES, seedFor } from "../../modes";
import { scheduleReminders } from "../../notifications";
import { useSettings } from "../../settings";
import { syncResults } from "../../sync";
import { themeById } from "../../themes";

// A challenge id as the server issues it; any other `challenge` param is ignored, since the
// server refuses a result carrying a malformed one.
const CHALLENGE_RE = new RegExp(`^[${CODE_ALPHABET}]{8}$`);

/**
 * Every solo mode and drill. `seed` fixes the board (dev links, challenges), and `challenge`
 * tags the result for that challenge's leaderboard (req 15); `mask` starts a practice
 * variant (req 13); the daily uses today's UTC seed.
 */
export default function SoloScreen() {
  const {
    mode,
    seed: given,
    mask,
    challenge,
  } = useLocalSearchParams<{
    mode: string;
    seed?: string;
    mask?: string;
    challenge?: string;
  }>();
  const challengeId = challenge && CHALLENGE_RE.test(challenge) ? challenge : null;
  const [seed] = useState(() => (isMode(mode) ? seedFor(mode, given, mask) : null));
  const theme = themeById(useSettings().theme);
  useEffect(() => {
    if (isMode(mode) && seed) track("mode_started", { mode });
  }, [mode, seed]);
  if (!isMode(mode) || !seed) return <Redirect href="/" />;

  const onFinish = (r: LocalResult) => {
    // A signed-in result joins the sync queue; a guest result stays local (req 27).
    saveResult({ ...r, challengeId, uid: currentUid() });
    void syncResults();
    track("mode_finished", { mode, score: r.score });
    if (mode === "daily") track("daily_played");
    if (challengeId) track("challenge_played", { mode });
    // Req 29: a played daily drops its reminder.
    if (mode === "daily") void scheduleReminders();
    router.replace(`/results/${r.id}`);
  };
  return (
    <View style={[styles.screen, { backgroundColor: theme.page }]}>
      <Stack.Screen options={{ title: MODE_TITLES[mode] }} />
      {mode === "isset" ? (
        <IsSetDrill seed={seed} onFinish={onFinish} />
      ) : mode === "third" ? (
        <ThirdCardDrill seed={seed} onFinish={onFinish} />
      ) : (
        <BoardGame mode={mode} seed={seed} onFinish={onFinish} />
      )}
    </View>
  );
}

type GameProps = { mode: BoardMode; seed: string; onFinish: (r: LocalResult) => void };

function BoardGame({ mode, seed, onFinish }: GameProps) {
  const game = useBoardGame(mode, seed, onFinish);
  const clock =
    game.trialMs === undefined
      ? formatMs(game.elapsed)
      : formatMs(Math.max(0, game.trialMs - game.elapsed));
  const status =
    game.k > 0
      ? `Found ${game.found.length} of ${game.k}`
      : game.trialMs === undefined
        ? `Deck ${game.deckLeft}`
        : `Sets ${game.takes}`;

  return (
    <>
      <View style={styles.header}>
        <Text testID="game-clock" style={styles.stat}>
          {clock}
        </Text>
        <Text testID="game-status" style={styles.stat}>
          {status}
        </Text>
      </View>
      <Board
        cards={game.board}
        selected={game.selected}
        lockoutUntil={game.lockoutUntil}
        onPressIn={game.tap}
      />
      {game.notice && (
        <Text testID="game-notice" style={styles.notice}>
          {game.notice}
        </Text>
      )}
      {game.k > 0 && <FoundSets sets={game.found} />}
    </>
  );
}

/** Req 9: the sets found so far, listed under the board. */
function FoundSets({ sets }: { sets: number[][] }) {
  const settings = useSettings();
  const theme = themeById(settings.theme);
  return (
    <View testID="found-sets" style={styles.found}>
      {sets.map((set) => (
        <View key={set.join()} style={styles.foundSet}>
          {set.map((id) => (
            <Card
              key={id}
              id={id}
              testID={`found-card-${id}`}
              theme={theme}
              colorblind={settings.colorblind}
              width={44}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  found: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center" },
  foundSet: { flexDirection: "row", gap: 2 },
  header: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 8 },
  notice: { fontSize: 16, fontWeight: "600", textAlign: "center" },
  screen: { flex: 1, padding: 16 },
  stat: { fontSize: 18, fontVariant: ["tabular-nums"], fontWeight: "600" },
});
