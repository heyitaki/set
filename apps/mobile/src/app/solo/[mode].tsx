import { CODE_ALPHABET, randomCode } from "@set/core";
import { Redirect, router, Stack, useIsFocused, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Board } from "../../components/Board";
import { IsSetDrill, ThirdCardDrill } from "../../components/Drill";
import { FoundSets } from "../../components/FoundSets";
import { GameHud } from "../../components/GameHud";
import { GameSurface } from "../../components/GameSurface";
import { GameToast } from "../../components/GameToast";
import { PauseCover } from "../../components/PauseCover";
import { track } from "../../analytics";
import { api } from "../../api";
import { currentUid } from "../../auth";
import { hasPlayed, type LocalResult, saveResult } from "../../db";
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
  const ranked = mode === "daily" || challengeId !== null;
  const [id] = useState(() => randomCode(16));
  const [seed] = useState(() => (isMode(mode) ? seedFor(mode, given, mask) : null));
  // A daily plays once, whatever route got here (a deep link, a seed link). Read once: finishing
  // saves the result, and Results must still open.
  const [replay] = useState(
    () => mode === "daily" && seed !== null && hasPlayed(seed, currentUid()),
  );
  const colors = useColors();
  useEffect(() => {
    if (isMode(mode) && seed && !replay) track("mode_started", { mode });
  }, [mode, seed, replay]);
  useEffect(() => {
    if (!currentUid() || !ranked || replay || !seed || !isMode(mode)) return;
    const path =
      mode === "daily"
        ? `/daily/${seed.slice("daily:".length)}/start`
        : `/challenges/${challengeId}/start`;
    api(path, { method: "POST", body: { resultId: id, seed } }).catch(() => {});
    // Once per game: the id, seed and mode are fixed for the screen's lifetime.
  }, []);
  const focused = useIsFocused();
  const [finishedId, setFinishedId] = useState<string | null>(null);
  useEffect(() => {
    if (!focused || !finishedId) return;
    setFinishedId(null);
    router.replace(`/results/${finishedId}`);
  }, [focused, finishedId]);
  if (replay) return <Redirect href="/daily" />;
  if (!isMode(mode) || !seed) return <Redirect href="/" />;

  const finish = (r: LocalResult) => {
    // A signed-in result joins the sync queue; a guest result stays local (req 27).
    saveResult({ ...r, challengeId, uid: currentUid() });
    void syncResults();
    track("mode_finished", { mode, score: r.score });
    if (mode === "daily") track("daily_played");
    if (challengeId) track("challenge_played", { mode });
    // Req 29: a played daily drops its reminder.
    if (mode === "daily") void scheduleReminders();
    setFinishedId(r.id);
  };
  // Saving and navigating in the last touch would hold its queued haptic until both were done. Back
  // can leave in between: the game is still saved, with no Results over the screen behind it.
  const onFinish = (r: LocalResult) => {
    setTimeout(() => finish(r), 0);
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
        <IsSetDrill seed={seed} id={id} ranked={ranked} onFinish={onFinish} />
      ) : mode === "third" ? (
        <ThirdCardDrill seed={seed} id={id} ranked={ranked} onFinish={onFinish} />
      ) : (
        <BoardGame mode={mode} seed={seed} id={id} ranked={ranked} onFinish={onFinish} />
      )}
      {/* Last, so it draws over the whole game. */}
      <PauseCover />
    </View>
  );
}

type GameProps = {
  mode: BoardMode;
  seed: string;
  id: string;
  ranked: boolean;
  onFinish: (r: LocalResult) => void;
};

function BoardGame({ mode, seed, id, ranked, onFinish }: GameProps) {
  const game = useBoardGame(mode, seed, onFinish, id, ranked);
  // Elapsed seconds round down, so a trial opens on its full minute and ends on 0:00.
  const clock = formatClock(
    game.trialMs === undefined ? game.elapsed : Math.max(0, game.trialMs / 1000 - game.elapsed),
  );
  const counter =
    game.k > 0
      ? { status: `Found ${game.found.length} of ${game.k}` }
      : game.trialMs === undefined
        ? { deckLeft: game.deckLeft }
        : { status: `Sets ${game.takes}` };

  return (
    <GameSurface>
      <GameHud
        {...counter}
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
