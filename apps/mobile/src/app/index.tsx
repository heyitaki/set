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
  DRILL_INK,
  Icon,
  type IconProps,
  ListRow,
  ListSection,
  Logo,
  minTarget,
  radius,
  Screen,
  SOLO_INK,
  space,
  type Ink,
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
  const dailyDone = hasPlayed(dailySeed(new Date()), account?.uid ?? null);
  const practice = useStats(account?.uid).stats?.weakness.practice[0];

  return (
    <Screen backdrop contentContainerStyle={styles.screen}>
      <View style={styles.header}>
        <Logo size={34} />
        <Text style={[typography.largeTitle, styles.title, { color: colors.label }]}>
          {APP_NAME}
        </Text>
        {/* Signing in unlocks stats and multiplayer, so a guest sees only the pill; nothing
            shows while Firebase restores the session (undefined), so no pill flashes. */}
        {account === null && (
          <View style={styles.pill}>
            <Button
              testID="sign-in"
              title="Sign in"
              variant="secondary"
              size="small"
              inline
              onPress={() => router.push("/sign-in")}
            />
          </View>
        )}
        {account && (
          <>
            <HeaderButton
              label="Stats"
              icon="chart.bar"
              testID="stats"
              href="/stats"
              ink={SOLO_INK}
            />
            <HeaderButton
              label="Profile"
              icon="person.crop.circle"
              testID="friends"
              href="/friends"
              ink={ACTION_INK}
            />
          </>
        )}
        <HeaderButton
          label="Settings"
          icon="gearshape"
          testID="settings"
          href="/settings"
          ink={ACTION_INK}
        />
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
          valueColor={dailyDone ? undefined : accents.text[MODE_INK.daily]}
          chevron
          onPress={() => router.push("/daily")}
        />
      </ListSection>
      <Group title="Solo" entries={SOLO_BOARD_MODES} ink={SOLO_INK} />
      <Group title="Drills" entries={DRILL_MODES} ink={DRILL_INK} />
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
  ink,
}: {
  label: string;
  icon: IconProps["name"];
  testID: string;
  href: "/stats" | "/settings" | "/friends";
  ink: Ink;
}) {
  const accents = useAccents();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push(href)}
      style={({ pressed }) => [styles.headerButton, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.circle, { backgroundColor: accents.tint[ink] }]}>
        <Icon name={icon} color={accents.text[ink]} />
      </View>
    </Pressable>
  );
}

function Group({
  entries,
  title,
  ink,
}: {
  entries: readonly (keyof typeof MODE_SUBTITLES)[];
  title: string;
  ink: Ink;
}) {
  const accents = useAccents();
  return (
    <ListSection header={title} headerColor={accents.text[ink]}>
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
  // The 32pt capsule plus Button's 8pt hitSlop gives a 48pt target. The 4pt end margin matches
  // the 8pt gap between the 36pt circles in their 44pt targets.
  pill: { height: minTarget, justifyContent: "center", marginEnd: space.xs },
  screen: { paddingTop: space.lg, gap: space.xl },
  streak: { flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: space.lg },
  title: { flex: 1, marginStart: space.sm },
});
