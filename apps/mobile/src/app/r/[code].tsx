import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Button, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View } from "react-native";
import { useAccount } from "../../account";
import { api } from "../../api";
import { Board } from "../../components/Board";
import { Card } from "../../components/Card";
import { FriendPicker, sentTo } from "../../components/FriendPicker";
import { roomUrl } from "../../links";
import { formatMs, typeName } from "../../modes";
import { type GameOver, type PublicSeat, useRoom } from "../../room";
import { useSettings } from "../../settings";
import { themeById } from "../../themes";

/** A room by code or link (req 17). Multiplayer requires sign-in. */
export default function RoomScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const account = useAccount();
  // Sign-in is pushed over this screen, not redirected to, so back after signing in returns
  // here. undefined: Firebase has not restored the session yet, so wait.
  useEffect(() => {
    if (account === null) router.push("/sign-in");
  }, [account]);
  if (account === undefined) return null;
  if (!account) return <Text style={styles.center}>Sign in to join this room</Text>;
  return <Room code={code.toUpperCase()} uid={account.uid} />;
}

type RoomApi = ReturnType<typeof useRoom>;

function Room({ code, uid }: { code: string; uid: string }) {
  const room = useRoom(code, uid);
  const theme = themeById(useSettings().theme);
  let body;
  if (room.error)
    body = (
      <Text testID="room-error" style={styles.center}>
        {room.error}
      </Text>
    );
  else if (room.phase === "game") body = <Game room={room} uid={uid} />;
  else if (room.phase === "lobby") body = <Lobby code={code} room={room} uid={uid} />;
  else body = <Text style={styles.center}>Connecting…</Text>;
  return (
    <View style={[styles.screen, { backgroundColor: theme.page }]}>
      <Stack.Screen options={{ title: `Room ${code}` }} />
      {room.reconnecting && !room.error && (
        <Text testID="reconnecting" style={styles.banner}>
          Reconnecting…
        </Text>
      )}
      {body}
      {room.gameOver && !room.error && (
        <PostGame
          gameOver={room.gameOver}
          isHost={room.host === uid}
          uid={uid}
          onDismiss={room.dismissGameOver}
          onRematch={() => room.send({ type: "rematch" })}
        />
      )}
    </View>
  );
}

/** Req 18's lobby: players, the team-mode toggle, team columns, and the host's controls. */
function Lobby({ code, room, uid }: { code: string; room: RoomApi; uid: string }) {
  const isHost = room.host === uid;
  /** The player the host picked to move; the next column tap moves them. */
  const [moving, setMoving] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const invite = async (uids: string[]) => {
    const r = await api<{ sent: string[] }>(`/rooms/${code}/invite`, {
      body: { uids },
      method: "POST",
    });
    return sentTo(r.sent.length);
  };
  const connected = room.seats.filter((s) => s.connected);
  const canStart =
    connected.length >= 2 && (!room.teams || room.teams.filter((t) => t.length > 0).length >= 2);
  const teamless = room.teams
    ? room.seats.filter((s) => !room.teams!.some((t) => t.includes(s.uid)))
    : room.seats;

  const chip = (s: PublicSeat) => (
    <Pressable
      key={s.uid}
      testID={`seat-${s.uid}`}
      disabled={!isHost || !room.teams}
      onPress={() => setMoving(moving === s.uid ? null : s.uid)}
      style={[styles.chip, moving === s.uid && styles.chipMoving]}
    >
      <Text>
        {s.username}
        {s.uid === room.host ? " (host)" : ""}
      </Text>
    </Pressable>
  );

  const tapTeam = (team: number) => {
    if (moving) room.send({ team, type: "team_move", uid: moving });
    else room.send({ team, type: "team_join" });
    setMoving(null);
  };

  return (
    <ScrollView contentContainerStyle={styles.lobby}>
      <Text testID="room-code" style={styles.code}>
        {code}
      </Text>
      <Button title="Share link" onPress={() => void Share.share({ message: roomUrl(code) })} />
      <Button
        testID="invite-friends"
        title="Invite friends"
        onPress={() => setInviting((on) => !on)}
      />
      {inviting && <FriendPicker testID="send-invite" onSend={invite} />}
      {isHost && (
        <View style={styles.row}>
          <Text>Teams</Text>
          <Switch
            testID="team-mode"
            value={room.teams !== null}
            onValueChange={(on) => room.send({ on, type: "team_mode" })}
          />
        </View>
      )}
      {teamless.length > 0 && <View style={styles.chips}>{teamless.map(chip)}</View>}
      {room.teams && (
        <View style={styles.columns}>
          {room.teams.map((members, i) => (
            <Pressable
              key={i}
              testID={`team-${i}`}
              onPress={() => tapTeam(i)}
              style={styles.column}
            >
              <Text style={styles.columnTitle}>Team {i + 1}</Text>
              {room.seats.filter((s) => members.includes(s.uid)).map(chip)}
              {isHost && (
                <Button
                  title="Remove"
                  onPress={() => room.send({ team: i, type: "team_remove" })}
                />
              )}
            </Pressable>
          ))}
        </View>
      )}
      {isHost && room.teams && (
        <View style={styles.row}>
          <Button title="Add team" onPress={() => room.send({ type: "team_add" })} />
          <Button title="Auto-balance" onPress={() => room.send({ type: "auto_balance" })} />
        </View>
      )}
      {isHost ? (
        <Button
          testID="start-game"
          title="Start"
          disabled={!canStart}
          onPress={() => room.send({ type: "start" })}
        />
      ) : (
        <Text>Waiting for the host to start</Text>
      )}
    </ScrollView>
  );
}

/** The live game: scores, the board, and the claim feedback around it (reqs 19, 20). */
function Game({ room, uid }: { room: RoomApi; uid: string }) {
  const scoreRows = room.teams
    ? room.teams.map((members, i) => ({
        key: `team-${i}`,
        label: `Team ${i + 1}`,
        score: members.reduce((sum, u) => sum + (room.scores[u] ?? 0), 0),
      }))
    : room.seats.map((s) => ({
        key: s.uid,
        label: s.uid === uid ? "You" : s.username,
        score: room.scores[s.uid] ?? 0,
      }));
  return (
    <>
      <View testID="scoreboard" style={styles.scores}>
        {scoreRows.map((row) => (
          <Text key={row.key} testID={`score-${row.key}`} style={styles.score}>
            {row.label} {row.score}
          </Text>
        ))}
        <Text style={styles.score}>Deck {room.deckLeft}</Text>
      </View>
      {/* Above the board, outside its container (Behavior notes). */}
      <View style={styles.toastSlot}>
        {room.toast && (
          <Text testID="toast" style={styles.toast}>
            {room.toast}
          </Text>
        )}
      </View>
      <Board
        cards={room.board}
        selected={room.selected}
        lockoutUntil={room.lockoutUntil}
        onPressIn={room.reconnecting ? undefined : room.tap}
      />
    </>
  );
}

type PostGameProps = {
  gameOver: GameOver;
  isHost: boolean;
  uid: string;
  onDismiss: () => void;
  onRematch: () => void;
};

/** Req 22's breakdown, shown over the lobby until dismissed. */
function PostGame({
  gameOver: { breakdown, ratings },
  isHost,
  uid,
  onDismiss,
  onRematch,
}: PostGameProps) {
  const settings = useSettings();
  const theme = themeById(settings.theme);
  const players = [...breakdown.players].sort((a, b) => a.rank - b.rank);
  const name = (u: string) => breakdown.players.find((p) => p.uid === u)?.username ?? "?";
  const missed = breakdown.players.find((p) => p.uid === uid)?.missedTypes ?? [];
  return (
    <View testID="post-game" style={[styles.postGame, { backgroundColor: theme.page }]}>
      <ScrollView contentContainerStyle={styles.lobby}>
        <Text style={styles.title}>{breakdown.early ? "Game ended early" : "Game over"}</Text>
        {breakdown.teams?.map((t) => (
          <Text key={t.team}>
            {t.rank}. Team {t.team + 1}: {t.score}
          </Text>
        ))}
        {players.map((p) => {
          const r = ratings?.[p.uid];
          return (
            <Text key={p.uid} testID={`result-${p.uid}`}>
              {breakdown.teams ? "" : `${p.rank}. `}
              {p.username}: {p.sets} sets, {p.misses} misses
              {r ? `, rating ${r.before} → ${r.after}` : ""}
            </Text>
          );
        })}
        <Text style={styles.heading}>Timeline</Text>
        {breakdown.timeline.map((take, i) => (
          <View key={i} style={styles.row}>
            <Text style={styles.time}>{formatMs(take.t)}</Text>
            <Text>{name(take.by)}</Text>
            {take.cards.map((id) => (
              <Card
                key={id}
                id={id}
                testID={`timeline-card-${id}`}
                theme={theme}
                colorblind={settings.colorblind}
                width={40}
              />
            ))}
          </View>
        ))}
        <Text style={styles.heading}>Set types you missed while they were on the board</Text>
        {missed.length === 0 ? (
          <Text>None</Text>
        ) : (
          missed.map((m) => <Text key={m}>{typeName(m)}</Text>)
        )}
        <View style={styles.row}>
          {isHost && <Button testID="rematch" title="Rematch" onPress={onRematch} />}
          <Button testID="dismiss-post-game" title="Back to lobby" onPress={onDismiss} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: "#f9a825", fontWeight: "600", padding: 8, textAlign: "center" },
  center: { fontSize: 18, marginTop: 48, textAlign: "center" },
  chip: { backgroundColor: "#eee", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipMoving: { backgroundColor: "#90caf9" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  code: { fontSize: 40, fontWeight: "700", letterSpacing: 4 },
  column: {
    borderColor: "#bbb",
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
    minWidth: 120,
    padding: 8,
  },
  columnTitle: { fontWeight: "700" },
  columns: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center" },
  heading: { fontSize: 16, fontWeight: "700", marginTop: 8 },
  lobby: { alignItems: "center", gap: 12, padding: 16 },
  postGame: { ...StyleSheet.absoluteFill },
  row: { alignItems: "center", flexDirection: "row", gap: 8 },
  score: { fontSize: 16, fontVariant: ["tabular-nums"], fontWeight: "600" },
  scores: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center" },
  screen: { flex: 1, padding: 16 },
  time: { fontVariant: ["tabular-nums"], width: 56 },
  title: { fontSize: 24, fontWeight: "700" },
  toast: {
    backgroundColor: "#333",
    borderRadius: 16,
    color: "#fff",
    overflow: "hidden",
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  toastSlot: { alignItems: "center", height: 36, justifyContent: "center" },
});
