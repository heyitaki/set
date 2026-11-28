import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Share, StyleSheet, Switch, Text, View } from "react-native";
import { useAccount } from "../../account";
import { api } from "../../api";
import { Board } from "../../components/Board";
import { Card } from "../../components/Card";
import { FriendPicker, sentTo } from "../../components/FriendPicker";
import { GameHud } from "../../components/GameHud";
import { GameSurface } from "../../components/GameSurface";
import { GameToast } from "../../components/GameToast";
import { SCOREBOARD_STYLE, Scoreboard, earScore } from "../../components/Scoreboard";
import { roomUrl } from "../../links";
import { formatMs, plural, typeName } from "../../modes";
import { type GameOver, type PublicSeat, useRoom } from "../../room";
import { useSettings } from "../../settings";
import { themeById } from "../../themes";
import {
  Button,
  Icon,
  ListRow,
  ListSection,
  numeric,
  Screen,
  space,
  typography,
  useColors,
  useAccents,
} from "../../ui";

/** A room by code or link (req 17). Multiplayer requires sign-in. */
export default function RoomScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const account = useAccount();
  const colors = useColors();

  // Push sign-in so back after authenticating returns to the room link.
  useEffect(() => {
    if (account === null) router.push("/sign-in");
  }, [account]);

  // undefined means Firebase has not restored the session yet, so wait.
  if (account === undefined) return null;
  if (!account)
    return (
      <Screen contentContainerStyle={styles.center}>
        <Stack.Screen options={{ title: "Room", statusBarHidden: false }} />
        <Text style={[typography.body, styles.centerText, { color: colors.secondaryLabel }]}>
          Sign in to join this room
        </Text>
      </Screen>
    );
  return <Room code={code.toUpperCase()} uid={account.uid} />;
}

type RoomApi = ReturnType<typeof useRoom>;

function Room({ code, uid }: { code: string; uid: string }) {
  const room = useRoom(code, uid);
  const colors = useColors();
  const playing = room.phase === "game" && !room.error;
  let body;
  if (room.error)
    body = (
      <Screen contentContainerStyle={styles.center}>
        <Text
          testID="room-error"
          style={[typography.body, styles.centerText, { color: colors.secondaryLabel }]}
        >
          {room.error}
        </Text>
      </Screen>
    );
  else if (room.phase === "game") body = <Game room={room} uid={uid} />;
  else if (room.phase === "lobby") body = <Lobby code={code} room={room} uid={uid} />;
  else
    body = (
      <Screen contentContainerStyle={styles.center}>
        <ActivityIndicator size="small" color={colors.secondaryLabel} />
        <Text style={[typography.body, styles.centerText, { color: colors.secondaryLabel }]}>
          Connecting…
        </Text>
      </Screen>
    );
  return (
    <View style={{ flex: 1, backgroundColor: colors.groupedBackground }}>
      <Stack.Screen
        options={{
          title: playing ? `Room ${code}` : "Room",
          headerShown: !playing,
          statusBarHidden: playing && !room.gameOver,
          gestureEnabled: !playing,
        }}
      />
      {room.reconnecting && !room.error && room.phase !== "game" && (
        <Text
          testID="reconnecting"
          style={[
            typography.footnote,
            styles.banner,
            { backgroundColor: colors.fill, color: colors.label },
          ]}
        >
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

/** Req 18's lobby: players, the team-mode toggle, teams, and the host's controls. */
function Lobby({ code, room, uid }: { code: string; room: RoomApi; uid: string }) {
  const colors = useColors();
  const accents = useAccents();
  const isHost = room.host === uid;

  // The player the host picked to move; the next team header tap moves them.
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
  const teamless = room.seats.filter((s) => !room.teams?.some((t) => t.includes(s.uid)));

  const seat = (s: PublicSeat) => (
    <ListRow
      key={s.uid}
      testID={`seat-${s.uid}`}
      title={s.username}
      icon="person.fill"
      // Each seat keeps one ink by join order, wherever teams move it.
      tint={accents.fill[room.seats.indexOf(s) % 3]}
      value={s.uid === room.host ? "Host" : undefined}
      accessible
      accessibilityState={{ selected: moving === s.uid }}
      onPress={isHost && room.teams ? () => setMoving(moving === s.uid ? null : s.uid) : undefined}
      accessory={moving === s.uid && <Icon name="checkmark" />}
      style={{ opacity: s.connected ? 1 : 0.4 }}
    />
  );

  const tapTeam = (team: number) => {
    if (moving) room.send({ team, type: "team_move", uid: moving });
    else room.send({ team, type: "team_join" });
    setMoving(null);
  };

  return (
    <Screen
      backdrop
      contentContainerStyle={styles.lobby}
      footer={
        isHost ? (
          <Button
            testID="start-game"
            title="Start"
            disabled={!canStart}
            onPress={() => room.send({ type: "start" })}
          />
        ) : (
          <Text style={[typography.footnote, styles.centerText, { color: colors.secondaryLabel }]}>
            Waiting for the host to start
          </Text>
        )
      }
    >
      <Text testID="room-code" style={[typography.largeTitle, numeric, styles.code]}>
        {/* The code is dealt across the three inks, one letter each in turn. */}
        {[...code].map((ch, i) => (
          <Text key={i} style={{ color: accents.text[i % 3] }}>
            {ch}
          </Text>
        ))}
      </Text>
      <View style={styles.actions}>
        <Button
          title="Share link"
          variant="secondary"
          icon="square.and.arrow.up"
          inline
          onPress={() => void Share.share({ message: roomUrl(code) })}
        />
        <Button
          testID="invite-friends"
          title="Invite friends"
          variant="secondary"
          icon="person.badge.plus"
          inline
          onPress={() => setInviting((on) => !on)}
        />
      </View>
      {inviting && (
        <FriendPicker
          testID="send-invite"
          header="Choose friends to invite"
          exclude={room.seats.map((s) => s.uid)}
          onSend={invite}
        />
      )}
      {teamless.length > 0 && <ListSection header="Players">{teamless.map(seat)}</ListSection>}
      {isHost && (
        <ListSection>
          <ListRow
            title="Teams"
            accessory={
              <Switch
                testID="team-mode"
                accessibilityLabel="Teams"
                value={room.teams !== null}
                onValueChange={(on) => {
                  setMoving(null);
                  room.send({ on, type: "team_mode" });
                }}
              />
            }
          />
        </ListSection>
      )}
      {room.teams?.map((members, i) => (
        <ListSection key={i}>
          <ListRow
            title={`Team ${i + 1}`}
            icon="person.3.fill"
            tint={accents.fill[i % 3]}
            testID={`team-${i}`}
            accessibilityRole="button"
            accessibilityLabel={moving ? `Move to Team ${i + 1}` : `Join Team ${i + 1}`}
            onPress={() => tapTeam(i)}
            chevron
          />
          {room.seats.filter((s) => members.includes(s.uid)).map(seat)}
          {members.length === 0 && <ListRow title="No players yet" />}
          {isHost && (
            <Button
              title="Remove"
              variant="destructive"
              onPress={() => room.send({ team: i, type: "team_remove" })}
            />
          )}
        </ListSection>
      ))}
      {isHost && room.teams && (
        <View style={styles.actions}>
          <Button
            title="Add team"
            variant="secondary"
            inline
            onPress={() => room.send({ type: "team_add" })}
          />
          <Button
            title="Auto-balance"
            variant="secondary"
            inline
            onPress={() => room.send({ type: "auto_balance" })}
          />
        </View>
      )}
    </Screen>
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
  const mine = room.teams ? `team-${room.teams.findIndex((t) => t.includes(uid))}` : uid;
  const ear = SCOREBOARD_STYLE === "ears" ? earScore(scoreRows, mine) : null;
  return (
    <GameSurface>
      {ear ? <GameHud clock={ear.you} status={ear.race} /> : <GameHud clock={null} />}
      {!ear && <Scoreboard rows={scoreRows} />}
      <View pointerEvents="box-none" style={styles.gameMessages}>
        {room.reconnecting && <GameToast text="Reconnecting…" testID="reconnecting" busy />}
        {room.toast && <GameToast text={room.toast} testID="toast" />}
      </View>
      <Board
        cards={room.board}
        selected={room.selected}
        lockoutUntil={room.lockoutUntil}
        lastTake={room.lastTake}
        lastMiss={room.lastMiss}
        uid={uid}
        takeLabel={room.seats.find((s) => s.uid === room.lastTake?.by)?.username}
        onPressIn={room.reconnecting ? undefined : room.tap}
      />
    </GameSurface>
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
  const colors = useColors();
  const players = [...breakdown.players].sort((a, b) => a.rank - b.rank);
  const name = (u: string) => breakdown.players.find((p) => p.uid === u)?.username ?? "?";
  const missed = breakdown.players.find((p) => p.uid === uid)?.missedTypes ?? [];
  return (
    <View
      testID="post-game"
      accessibilityViewIsModal
      style={[styles.postGame, { backgroundColor: colors.groupedBackground }]}
    >
      <Screen
        contentContainerStyle={styles.lobby}
        footer={
          <>
            {isHost && <Button testID="rematch" title="Rematch" onPress={onRematch} />}
            <Button
              testID="dismiss-post-game"
              title="Back to lobby"
              variant="secondary"
              onPress={onDismiss}
            />
          </>
        }
      >
        <Text style={[typography.title1, styles.heading, { color: colors.label }]}>
          {breakdown.early ? "Game ended early" : "Game over"}
        </Text>
        <ListSection>
          {breakdown.teams?.map((t) => (
            <ListRow
              key={t.team}
              title={`${t.rank}. Team ${t.team + 1}`}
              value={plural(t.score, "set")}
            />
          ))}
          {players.map((p) => {
            const r = ratings?.[p.uid];
            const line = `${plural(p.sets, "set")}, ${plural(p.misses, "miss", "misses")}`;
            const rating = r && `Rating ${r.before} → ${r.after}`;
            return (
              <View
                key={p.uid}
                testID={`result-${p.uid}`}
                // The screen reader gets one sentence; the visible row drops its punctuation.
                accessible
                accessibilityLabel={[`${p.rank}. ${p.username}`, line, rating]
                  .filter(Boolean)
                  .join(", ")}
                style={styles.standing}
              >
                {!breakdown.teams && (
                  <Text
                    style={[
                      typography.body,
                      numeric,
                      styles.rank,
                      { color: colors.secondaryLabel },
                    ]}
                  >
                    {p.rank}.
                  </Text>
                )}
                <View style={styles.player}>
                  <Text style={[typography.headline, { color: colors.label }]}>{p.username}</Text>
                  <Text style={[typography.subheadline, { color: colors.secondaryLabel }]}>
                    {line}
                  </Text>
                </View>
                {rating && (
                  <Text
                    style={[
                      typography.footnote,
                      numeric,
                      styles.rating,
                      { color: colors.secondaryLabel },
                    ]}
                  >
                    {rating}
                  </Text>
                )}
              </View>
            );
          })}
        </ListSection>
        <ListSection header="Timeline">
          {breakdown.timeline.map((take, i) => (
            <View key={i} style={styles.timeline}>
              <View style={styles.take}>
                <Text
                  style={[
                    typography.footnote,
                    numeric,
                    styles.time,
                    { color: colors.secondaryLabel },
                  ]}
                >
                  {formatMs(take.t)}
                </Text>
                <Text style={[typography.body, styles.player, { color: colors.label }]}>
                  {name(take.by)}
                </Text>
              </View>
              <View style={styles.cards}>
                {take.cards.map((id) => (
                  <Card key={id} id={id} testID={`timeline-card-${id}`} theme={theme} width={40} />
                ))}
              </View>
            </View>
          ))}
          {breakdown.timeline.length === 0 && <ListRow title="None" />}
        </ListSection>
        <ListSection header="Set types you missed while they were on the board">
          {missed.length === 0 ? (
            <ListRow title="None" />
          ) : (
            missed.map((m) => <ListRow key={m} title={typeName(m)} />)
          )}
        </ListSection>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space.sm,
    marginHorizontal: space.lg,
  },
  banner: { padding: space.sm, textAlign: "center" },
  cards: { flexDirection: "row", gap: space.xs },
  center: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: space.xl,
    gap: space.md,
  },
  centerText: { textAlign: "center" },
  code: { fontSize: 48, lineHeight: 58, letterSpacing: 6, textAlign: "center" },
  gameMessages: { alignItems: "center", minHeight: 28, gap: 4 },
  heading: { textAlign: "center", marginHorizontal: space.lg },
  lobby: { paddingTop: space.xxl, gap: space.xl },
  player: { flex: 1 },
  postGame: { ...StyleSheet.absoluteFill },
  rank: { width: 32 },
  rating: { flexShrink: 1, textAlign: "right" },
  standing: {
    flexDirection: "row",
    alignItems: "center",
    padding: space.lg,
    gap: space.sm,
  },
  take: { flexDirection: "row", alignItems: "center", gap: space.sm, flex: 1 },
  time: { width: 56 },
  timeline: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    padding: space.lg,
    gap: space.sm,
  },
});
