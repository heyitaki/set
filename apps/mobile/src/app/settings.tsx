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
import { deleteAccount, signOutAccount, useAccount } from "../account";
import { Card } from "../components/Card";
import { reminderEnabled, setReminderEnabled } from "../notifications";
import { updateSettings, useSettings } from "../settings";
import { THEMES } from "../themes";
import {
  Button,
  type IconProps,
  ListRow,
  ListSection,
  radius,
  Screen,
  space,
  typography,
  useColors,
} from "../ui";

// Preview cards from card-themes.html's picker: [0,0,0,0], [1,1,1,1], [2,2,2,2].
const PREVIEW = [0, 40, 80];

type Toggle = {
  key: "colorblind" | "sounds" | "haptics";
  label: string;
  icon: IconProps["name"];
};
const TOGGLES: Toggle[] = [
  { key: "sounds", label: "Sounds", icon: "speaker.wave.2" },
  { key: "haptics", label: "Haptics", icon: "iphone.radiowaves.left.and.right" },
  { key: "colorblind", label: "Colorblind cards", icon: "eye" },
];

export default function SettingsScreen() {
  const settings = useSettings();
  const account = useAccount();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(
    72,
    ((width - 2 * space.lg - space.md) / 2 - 2 * space.sm - 4 - 2 * space.xs) / 3,
  );
  const [reminder, setReminder] = useState(reminderEnabled);
  const [status, setStatus] = useState("");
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
  return (
    <Screen contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Settings", headerLargeTitle: true }} />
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
                      outlineColor: chosen ? colors.label : "transparent",
                    },
                  ]}
                >
                  {PREVIEW.map((id) => (
                    <Card
                      key={id}
                      id={id}
                      theme={t}
                      colorblind={settings.colorblind}
                      width={cardWidth}
                    />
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
      <ListSection header="Game">
        {TOGGLES.map(({ key, label, icon }) => (
          <ListRow
            key={key}
            title={label}
            icon={icon}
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
          icon="bell"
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
      <View style={styles.account}>
        <ListSection header="Account">
          {account && (
            <ListRow
              testID="account-username"
              title={account.username ? `@${account.username}` : "No username yet"}
              icon="person.crop.circle"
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
              onPress={() => void signOutAccount()}
            />
          )}
          {account && (
            <ListRow
              testID="delete-account"
              title="Delete account"
              icon="trash"
              destructive
              onPress={confirmDelete}
            />
          )}
          {!account && (
            <ListRow
              testID="settings-sign-in"
              title="Sign in"
              icon="person.crop.circle"
              chevron
              onPress={() => router.push("/sign-in")}
            />
          )}
        </ListSection>
        {status !== "" && (
          <Text
            testID="account-status"
            style={[typography.footnote, styles.footer, { color: colors.secondaryLabel }]}
          >
            {status}
          </Text>
        )}
      </View>
    </Screen>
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
  account: { gap: space.sm },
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
  theme: { flex: 1, gap: space.sm },
  themeName: { textAlign: "center" },
  themes: { flexDirection: "row", gap: space.md },
  themeSection: { marginHorizontal: space.lg, gap: space.sm },
});
