import { dailySeed, streak } from "@set/core";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAccount } from "../account";
import { PracticeCard } from "../components/PracticeCard";
import { APP_NAME } from "../config";
import { hasPlayed, localDate, playedDates, useGamesVersion } from "../db";
import {
  DRILL_MODES,
  MODE_ICONS,
  MODE_INK,
  MODE_SUBTITLES,
  MODE_TITLES,
  SOLO_BOARD_MODES,
} from "../modes";
import { useStats } from "../stats";
import {
  ACTION_INK,
  Button,
  Icon,
  type IconProps,
  ListRow,
  ListSection,
  Logo,
  minTarget,
  radius,
  Screen,
  space,
  typography,
  useAccents,
  useColors,
} from "../ui";

/** Spec UI/UX Home: header, play modes, and the weakest-type practice card. */
export default function Home() {
  const account = useAccount();
  const colors = useColors();
  const accents = useAccents();

  // Home stays mounted while games update the local history.
  useGamesVersion();
  const days = streak(playedDates(), localDate(new Date()));
  const dailyDone = hasPlayed(dailySeed(new Date()));
  const practice = useStats(account?.uid).stats?.weakness.practice[0];

  return (
    <Screen backdrop contentContainerStyle={styles.screen}>
      <View style={styles.header}>
        <Logo size={34} />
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
          <Icon name="flame.fill" size={16} color={accents.text[0]} />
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
          icon={MODE_ICONS.daily}
          tint={accents.fill[MODE_INK.daily]}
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
  const accents = useAccents();
  const ink = accents.text[ACTION_INK];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push(href)}
      style={({ pressed }) => [styles.headerButton, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.circle, { backgroundColor: accents.tinted }]}>
        <Icon name={icon} color={ink} />
      </View>
    </Pressable>
  );
}

function Group({
  entries,
  title,
}: {
  entries: readonly (keyof typeof MODE_SUBTITLES)[];
  title: string;
}) {
  const accents = useAccents();
  return (
    <ListSection header={title}>
      {entries.map((mode) => (
        <ListRow
          key={mode}
          testID={`play-${mode}`}
          title={MODE_TITLES[mode]}
          icon={MODE_ICONS[mode]}
          tint={accents.fill[MODE_INK[mode]]}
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
  title: { flex: 1, marginStart: space.sm },
});
