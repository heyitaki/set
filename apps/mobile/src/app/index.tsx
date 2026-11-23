import { dailySeed, streak } from "@trios/core";
import { type Href, Link } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useAccount } from "../account";
import { PracticeCard } from "../components/PracticeCard";
import { APP_NAME } from "../config";
import { hasPlayed, localDate, playedDates, useGamesVersion } from "../db";
import { DRILL_MODES, MODE_TITLES, SOLO_BOARD_MODES } from "../modes";
import { useStats } from "../stats";

/** Spec UI/UX Home: header, big buttons, and the weakest-type practice card. */
export default function Home() {
  const account = useAccount();
  // Re-read the local rows whenever a game is stored, since Home stays mounted.
  useGamesVersion();
  const days = streak(playedDates(), localDate(new Date()));
  const dailyDone = hasPlayed(dailySeed(new Date()));
  const practice = useStats(account?.uid).stats?.weakness.practice[0];

  return (
    // The root layout hides the native header here; "automatic" clears the status bar.
    <ScrollView contentContainerStyle={styles.screen} contentInsetAdjustmentBehavior="automatic">
      <View style={styles.header}>
        <Text testID="home-streak" style={styles.streak}>
          {days === 1 ? "1 day streak" : `${days} day streak`}
        </Text>
        <Text style={styles.title}>{APP_NAME}</Text>
        {account ? (
          <Link testID="friends" href="/friends" style={styles.profile}>
            {account.username ?? "Profile"}
          </Link>
        ) : (
          <Link testID="sign-in" href="/sign-in" style={styles.profile}>
            Sign in
          </Link>
        )}
      </View>
      <Big testID="play-friends" href="/play" label="Play with friends" />
      <Big testID="play-daily" href="/daily" label={`Daily: ${dailyDone ? "done" : "not done"}`} />
      <Group title="Solo" modes={SOLO_BOARD_MODES} />
      <Group title="Drills" modes={DRILL_MODES} />
      {practice !== undefined && (
        <PracticeCard mask={practice} title="Practice your weakest type" />
      )}
      <View style={styles.footer}>
        <Link testID="stats" href="/stats" style={styles.small}>
          Stats
        </Link>
        <Link testID="settings" href="/settings" style={styles.small}>
          Settings
        </Link>
      </View>
    </ScrollView>
  );
}

function Big({ href, label, testID }: { href: Href; label: string; testID: string }) {
  return (
    <Link testID={testID} href={href} style={styles.big}>
      {label}
    </Link>
  );
}

function Group({ modes, title }: { modes: readonly (keyof typeof MODE_TITLES)[]; title: string }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      <View style={styles.row}>
        {modes.map((m) => (
          <Link key={m} testID={`play-${m}`} href={`/start/${m}`} style={styles.chip}>
            {MODE_TITLES[m]}
          </Link>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  big: {
    alignSelf: "stretch",
    backgroundColor: "#222",
    borderRadius: 14,
    color: "#fff",
    fontSize: 20,
    fontWeight: "600",
    overflow: "hidden",
    padding: 18,
    textAlign: "center",
  },
  chip: {
    borderColor: "#222",
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    fontSize: 15,
    padding: 12,
    textAlign: "center",
  },
  footer: { flexDirection: "row", gap: 24, justifyContent: "center" },
  group: { alignSelf: "stretch", gap: 8 },
  groupTitle: { fontSize: 16, fontWeight: "600" },
  header: {
    alignItems: "center",
    alignSelf: "stretch",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  profile: { fontSize: 15, fontWeight: "600" },
  row: { flexDirection: "row", gap: 8 },
  screen: { alignItems: "center", gap: 16, padding: 20 },
  small: { fontSize: 16 },
  streak: { fontSize: 15, fontVariant: ["tabular-nums"] },
  title: { fontSize: 22, fontWeight: "700" },
});
