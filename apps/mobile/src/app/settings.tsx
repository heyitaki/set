import { router, Stack } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { nativeApplicationVersion, nativeBuildVersion } from "expo-application";
import { deleteAccount, ResetRefused, resetStats, signOutAccount, useAccount } from "../account";
import { ApiError } from "../api";
import { Card } from "../components/Card";
import { queuedResultIds } from "../db";
import { reminderEnabled, setReminderEnabled } from "../notifications";
import { bundleLabel } from "../ota";
import { updateSettings, useSettings } from "../settings";
import { THEMES } from "../themes";
import {
  ACTION_INK,
  Button,
  type IconProps,
  type Ink,
  ListRow,
  ListSection,
  Logo,
  radius,
  Screen,
  space,
  typography,
  useAccents,
  useColors,
} from "../ui";

// Preview cards from card-themes.html's picker: [0,0,0,0], [1,1,1,1], [2,2,2,2].
const PREVIEW = [0, 40, 80];

type Toggle = {
  key: "sounds" | "haptics";
  label: string;
  icon: IconProps["name"];
  ink: Ink;
};
const TOGGLES: Toggle[] = [
  { key: "sounds", label: "Sounds", icon: "speaker.wave.2.fill", ink: 0 },
  { key: "haptics", label: "Haptics", icon: "iphone.radiowaves.left.and.right", ink: 2 },
];

const VERSION = `Version ${nativeApplicationVersion} (${nativeBuildVersion})`;

export default function SettingsScreen() {
  const settings = useSettings();
  const account = useAccount();
  const colors = useColors();
  const accents = useAccents();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(
    72,
    ((width - 2 * space.lg - space.md) / 2 - 2 * space.sm - 4 - 2 * space.xs) / 3,
  );
  const [reminder, setReminder] = useState(reminderEnabled);
  const [status, setStatus] = useState("");
  const [statsStatus, setStatsStatus] = useState("");
  const [resetting, setResetting] = useState(false);
  const toggleReminder = (on: boolean) => {
    setReminder(on);
    void setReminderEnabled(on);
  };
  const confirmDelete = () =>
    Alert.alert(
      "Delete account?",
      "Your username, friends, results, stats, and ratings are deleted. This can't be undone.",
      [
        { style: "cancel", text: "Cancel" },
        {
          onPress: () => {
            setStatus("Deleting…");
            deleteAccount(askPassword).then(
              (full) =>
                setStatus(
                  full
                    ? "Account deleted"
                    : "Your data was deleted, but not the sign-in. Sign in and delete again to remove it.",
                ),
              () => setStatus("Couldn't delete the account, try again"),
            );
          },
          style: "destructive",
          text: "Delete",
        },
      ],
    );
  const confirmReset = () => {
    const uid = account?.uid ?? null;
    const waiting = queuedResultIds().length
      ? " Games waiting to upload are deleted from this phone once they have."
      : "";
    Alert.alert(
      "Reset stats?",
      (uid
        ? "Your trends, weak spots, multiplayer record, rating, and activity start over on every device. Games saved on this phone are deleted, so personal bests and your streak restart. Leaderboard places and other players' records stay."
        : "Every game saved on this phone is deleted, so personal bests and your streak start over.") +
        waiting +
        " This can't be undone.",
      [
        { style: "cancel", text: "Cancel" },
        {
          onPress: () => {
            setResetting(true);
            setStatsStatus("Resetting…");
            resetStats(uid)
              .then(
                () => setStatsStatus("Stats reset"),
                (e: unknown) =>
                  setStatsStatus(
                    e instanceof ResetRefused
                      ? e.message
                      : e instanceof ApiError
                        ? "Couldn't reset your stats. Try again later."
                        : "Couldn't confirm the reset. Check your connection and try again.",
                  ),
              )
              .finally(() => setResetting(false));
          },
          style: "destructive",
          text: "Reset",
        },
      ],
    );
  };
  return (
    <Screen contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Settings", headerLargeTitle: true }} />
      <View style={styles.appearance}>
        <View style={styles.themeSection}>
          <Text style={[typography.footnote, styles.caption, { color: colors.secondaryLabel }]}>
            Theme
          </Text>
          <View accessibilityRole="radiogroup" style={styles.themes}>
            {THEMES.map((t) => {
              const chosen = settings.theme === t.id;
              return (
                <Pressable
                  key={t.id}
                  testID={`theme-${t.id}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: chosen }}
                  accessibilityLabel={t.name}
                  onPress={() => updateSettings({ theme: t.id })}
                  style={styles.theme}
                >
                  <View
                    style={[
                      styles.preview,
                      {
                        backgroundColor: t.page,
                        borderColor: t.page,
                        outlineColor: chosen ? accents.text[ACTION_INK] : "transparent",
                      },
                    ]}
                  >
                    {PREVIEW.map((id) => (
                      <Card key={id} id={id} theme={t} width={cardWidth} />
                    ))}
                  </View>
                  <Text style={[typography.subheadline, styles.themeName, { color: colors.label }]}>
                    {t.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <ListSection>
          <ListRow
            title="Dark mode"
            icon="moon.fill"
            tint={accents.fill[2]}
            accessory={
              <Switch
                testID="toggle-dark"
                accessibilityLabel="Dark mode"
                value={settings.appearance === "dark"}
                onValueChange={(dark) => updateSettings({ appearance: dark ? "dark" : "light" })}
              />
            }
          />
        </ListSection>
      </View>
      <ListSection header="Game">
        {TOGGLES.map(({ key, label, icon, ink }) => (
          <ListRow
            key={key}
            title={label}
            icon={icon}
            tint={accents.fill[ink]}
            accessory={
              <Switch
                testID={`toggle-${key}`}
                accessibilityLabel={label}
                value={settings[key]}
                onValueChange={(v) => updateSettings({ [key]: v })}
              />
            }
          />
        ))}
      </ListSection>
      <ListSection header="Notifications">
        <ListRow
          title="Daily reminder"
          icon="bell.fill"
          tint={accents.fill[0]}
          accessory={
            <Switch
              testID="toggle-reminder"
              accessibilityLabel="Daily reminder"
              value={reminder}
              onValueChange={toggleReminder}
            />
          }
        />
      </ListSection>
      <View style={styles.section}>
        <ListSection header="Stats">
          <ListRow
            testID="reset-stats"
            title="Reset stats"
            icon="arrow.counterclockwise"
            tint={colors.destructive}
            destructive
            disabled={account === undefined || resetting}
            onPress={confirmReset}
          />
        </ListSection>
        <Status testID="stats-status" text={statsStatus} />
      </View>
      <View style={styles.section}>
        <ListSection header="Account">
          {account && (
            <ListRow
              testID="account-username"
              title={account.username ? `@${account.username}` : "No username yet"}
              icon="person.fill"
              tint={accents.fill[ACTION_INK]}
              style={styles.actionRow}
              accessory={
                <Button
                  testID="change-username"
                  title="Change"
                  variant="plain"
                  size="small"
                  inline
                  onPress={() => router.push("/username")}
                />
              }
            />
          )}
          {account && (
            <ListRow
              testID="sign-out"
              title="Sign out"
              icon="rectangle.portrait.and.arrow.right"
              tint={colors.secondaryLabel}
              onPress={() => void signOutAccount()}
            />
          )}
          {account && (
            <ListRow
              testID="delete-account"
              title="Delete account"
              icon="trash.fill"
              tint={colors.destructive}
              destructive
              onPress={confirmDelete}
            />
          )}
          {!account && (
            <ListRow
              testID="settings-sign-in"
              title="Sign in"
              icon="person.fill"
              tint={accents.fill[ACTION_INK]}
              chevron
              onPress={() => router.push("/sign-in")}
            />
          )}
        </ListSection>
        <Status testID="account-status" text={status} />
      </View>
      <View style={styles.about}>
        <Logo size={28} />
        <Text style={[typography.footnote, styles.version, { color: colors.hudSecondaryLabel }]}>
          {[VERSION, bundleLabel()].filter(Boolean).join(" · ")}
        </Text>
      </View>
    </Screen>
  );
}

function Status({ testID, text }: { testID: string; text: string }) {
  const colors = useColors();
  if (!text) return null;
  return (
    <Text
      testID={testID}
      style={[typography.footnote, styles.footer, { color: colors.secondaryLabel }]}
    >
      {text}
    </Text>
  );
}

/** iOS's secure text prompt, for re-authenticating an email account before deletion. */
const askPassword = () =>
  new Promise<string | null>((resolve) =>
    Alert.prompt(
      "Confirm your password",
      "Firebase needs a recent sign-in to delete the account.",
      [
        { onPress: () => resolve(null), style: "cancel", text: "Cancel" },
        { onPress: (p?: string) => resolve(p ?? ""), style: "destructive", text: "Delete" },
      ],
      "secure-text",
    ),
  );

const styles = StyleSheet.create({
  about: { alignItems: "center", gap: space.xs, marginTop: space.sm },
  appearance: { gap: space.lg },
  actionRow: { paddingVertical: space.sm },
  caption: { marginHorizontal: space.lg },
  footer: { marginHorizontal: space.xxl },
  preview: {
    flexDirection: "row",
    justifyContent: "center",
    gap: space.xs,
    padding: space.sm,
    borderRadius: radius.card,
    borderWidth: 2,
    outlineWidth: 2,
    outlineOffset: 3,
  },
  screen: { paddingTop: space.lg, gap: space.xl },
  section: { gap: space.sm },
  theme: { flex: 1, gap: space.sm },
  themeName: { textAlign: "center" },
  themes: { flexDirection: "row", gap: space.md },
  themeSection: { marginHorizontal: space.lg, gap: space.sm },

  // Large text wraps the line: it stays centered and off the screen edges.
  version: { textAlign: "center", marginHorizontal: space.lg },
});
