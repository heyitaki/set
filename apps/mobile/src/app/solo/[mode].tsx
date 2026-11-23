import { newSeed } from "@trios/core";
import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Board } from "../../components/Board";
import { saveResult } from "../../db";
import { useBoardGame } from "../../game/useBoardGame";
import { formatMs, isSoloBoardMode, MODE_TITLES, type SoloBoardMode } from "../../modes";
import { useSettings } from "../../settings";
import { themeById } from "../../themes";

export default function SoloScreen() {
  const { mode } = useLocalSearchParams<{ mode: string }>();
  const [seed] = useState(() => (isSoloBoardMode(mode) ? newSeed(mode) : ""));
  if (!isSoloBoardMode(mode)) return <Redirect href="/" />;
  return <SoloGame mode={mode} seed={seed} />;
}

function SoloGame({ mode, seed }: { mode: SoloBoardMode; seed: string }) {
  const theme = themeById(useSettings().theme);
  const game = useBoardGame(mode, seed, (r) => {
    saveResult(r);
    router.replace(`/results/${r.id}`);
  });
  const clock =
    game.trialMs === undefined
      ? formatMs(game.elapsed)
      : formatMs(Math.max(0, game.trialMs - game.elapsed));

  return (
    <View style={[styles.screen, { backgroundColor: theme.page }]}>
      <Stack.Screen options={{ title: MODE_TITLES[mode] }} />
      <View style={styles.header}>
        <Text testID="game-clock" style={styles.stat}>
          {clock}
        </Text>
        <Text testID="game-status" style={styles.stat}>
          {game.trialMs === undefined ? `Deck ${game.deckLeft}` : `Sets ${game.takes}`}
        </Text>
      </View>
      <Board
        cards={game.board}
        selected={game.selected}
        lockoutUntil={game.lockoutUntil}
        onPressIn={game.tap}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 8 },
  screen: { flex: 1, padding: 16 },
  stat: { fontSize: 18, fontVariant: ["tabular-nums"], fontWeight: "600" },
});
