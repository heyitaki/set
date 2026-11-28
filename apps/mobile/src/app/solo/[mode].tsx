import { CODE_ALPHABET } from "@set/core";
import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Board } from "../../components/Board";
import { IsSetDrill, ThirdCardDrill } from "../../components/Drill";
import { FoundSets } from "../../components/FoundSets";
import { GameHud } from "../../components/GameHud";
import { GameSurface } from "../../components/GameSurface";
import { GameToast } from "../../components/GameToast";
import { track } from "../../analytics";
import { currentUid } from "../../auth";
import { type LocalResult, saveResult } from "../../db";
import { useBoardGame } from "../../game/useBoardGame";
import { type BoardMode, formatClock, isMode, MODE_TITLES, seedFor } from "../../modes";
import { scheduleReminders } from "../../notifications";
import { syncResults } from "../../sync";
import { useColors } from "../../ui";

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
  const colors = useColors();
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
    <View style={{ flex: 1, backgroundColor: colors.groupedBackground }}>
      <Stack.Screen
        options={{
          title: MODE_TITLES[mode],
          headerShown: false,
          statusBarHidden: true,
          gestureEnabled: false,
        }}
      />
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
  // A countdown rounds up, so a trial opens on its full minute and ends on 0:00.
  const clock =
    game.trialMs === undefined
      ? formatClock(Math.floor(game.elapsed / 1000))
      : formatClock(Math.ceil(Math.max(0, game.trialMs - game.elapsed) / 1000));
  // Full deck shows the cards left under its clock instead of a counter.
  const status =
    game.k > 0
      ? `Found ${game.found.length} of ${game.k}`
      : game.trialMs === undefined
        ? undefined
        : `Sets ${game.takes}`;

  return (
    <GameSurface>
      <GameHud
        status={status}
        deckLeft={status === undefined ? game.deckLeft : undefined}
        clock={clock}
        notice={game.notice && <GameToast text={game.notice} testID="game-notice" />}
      />
      <Board
        cards={game.board}
        selected={game.selected}
        lockoutUntil={game.lockoutUntil}
        lastTake={game.lastTake}
        lastMiss={game.lastMiss}
        onPressIn={game.tap}
      />
      {game.k > 0 && <FoundSets sets={game.found} count={game.k} />}
    </GameSurface>
  );
}
