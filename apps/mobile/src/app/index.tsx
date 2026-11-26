import { dailySeed, streak } from "@set/core";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAccount } from "../account";
import { PracticeCard } from "../components/PracticeCard";
import { APP_NAME } from "../config";
import { hasPlayed, localDate, playedDates, useGamesVersion } from "../db";
import { DRILL_MODES, MODE_SUBTITLES, MODE_TITLES, SOLO_BOARD_MODES } from "../modes";
import { useStats } from "../stats";
import {
  Button,
  Icon,
  type IconProps,
  ListRow,
  ListSection,
  minTarget,
  radius,
  Screen,
  space,
  typography,
  useColors,
} from "../ui";

const modeIcons = {
  full: "rectangle.stack",
  trial60: "timer",
  trial180: "timer",
  findall: "square.grid.3x3",
  isset: "questionmark.square",
  third: "plus.square",
} satisfies Record<keyof typeof MODE_SUBTITLES, IconProps["name"]>;

/** Spec UI/UX Home: header, play modes, and the weakest-type practice card. */
export default function Home() {
  const account = useAccount();
  const colors = useColors();

  // Home stays mounted while games update the local history.
  useGamesVersion();
  const days = streak(playedDates(), localDate(new Date()));
  const dailyDone = hasPlayed(dailySeed(new Date()));
  const practice = useStats(account?.uid).stats?.weakness.practice[0];

  return (
    <Screen contentContainerStyle={styles.screen}>
      <View style={styles.header}>
        <Text style={[typography.largeTitle, styles.title, { color: colors.label }]}>
          {APP_NAME}
        </Text>
        <HeaderButton label="Stats" icon="chart.bar" testID="stats" href="/stats" />
        <HeaderButton label="Settings" icon="gearshape" testID="settings" href="/settings" />
        {account ? (
          <HeaderButton
            label="Profile"
            icon="person.crop.circle"
            testID="friends"
            href="/friends"
          />
        ) : (
          <Button
            testID="sign-in"
            title="Sign in"
            variant="plain"
            inline
            onPress={() => router.push("/sign-in")}
          />
        )}
      </View>
      {days > 0 && (
        <View style={styles.streak}>
          <Icon name="flame.fill" size={16} color={colors.secondaryLabel} />
          <Text
            testID="home-streak"
            style={[typography.subheadline, { color: colors.secondaryLabel }]}
          >
            {days} day streak
          </Text>
        </View>
      )}
      <View style={styles.action}>
        <Button
          testID="play-friends"
          title="Play with friends"
          icon="person.2.fill"
          onPress={() => router.push("/play")}
        />
      </View>
      <ListSection>
        <ListRow
          testID="play-daily"
          title="Daily puzzle"
          icon="calendar"
          value={dailyDone ? "Done" : "New"}
          chevron
          onPress={() => router.push("/daily")}
        />
      </ListSection>
      <Group title="Solo" entries={SOLO_BOARD_MODES} />
      <Group title="Drills" entries={DRILL_MODES} />
      {practice !== undefined && (
        <PracticeCard mask={practice} title="Practice your weakest type" />
      )}
    </Screen>
  );
}

function HeaderButton({
  label,
  icon,
  testID,
  href,
}: {
  label: string;
  icon: IconProps["name"];
  testID: string;
  href: "/stats" | "/settings" | "/friends";
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push(href)}
      style={({ pressed }) => [styles.headerButton, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.circle, { backgroundColor: colors.fill }]}>
        <Icon name={icon} />
      </View>
    </Pressable>
  );
}

function Group({
  entries,
  title,
}: {
  entries: readonly (keyof typeof modeIcons)[];
  title: string;
}) {
  return (
    <ListSection header={title}>
      {entries.map((mode) => (
        <ListRow
          key={mode}
          testID={`play-${mode}`}
          title={MODE_TITLES[mode]}
          icon={modeIcons[mode]}
          subtitle={MODE_SUBTITLES[mode]}
          chevron
          onPress={() => router.push(`/start/${mode}`)}
        />
      ))}
    </ListSection>
  );
}

const styles = StyleSheet.create({
  action: { marginHorizontal: space.lg },
  circle: {
    width: 36,
    height: 36,
    borderRadius: radius.control,
    alignItems: "center",
    justifyContent: "center",
  },
  header: { flexDirection: "row", alignItems: "center", marginHorizontal: space.lg },
  headerButton: {
    width: minTarget,
    height: minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  screen: { paddingTop: space.lg, gap: space.xl },
  streak: { flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: space.lg },
  title: { flex: 1 },
});
