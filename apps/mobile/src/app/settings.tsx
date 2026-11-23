import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { deleteAccount, signOutAccount, useAccount } from "../account";
import { Card } from "../components/Card";
import { reminderEnabled, setReminderEnabled } from "../notifications";
import { type Settings, updateSettings, useSettings } from "../settings";
import { THEMES } from "../themes";

// Preview cards from card-themes.html's picker: [0,0,0,0], [1,1,1,1], [2,2,2,2].
const PREVIEW = [0, 40, 80];

type Toggle = { key: "colorblind" | "sounds" | "haptics"; label: string };
const TOGGLES: Toggle[] = [
  { key: "colorblind", label: "Colorblind palette" },
  { key: "sounds", label: "Sounds" },
  { key: "haptics", label: "Haptics" },
];

export default function SettingsScreen() {
  const settings = useSettings();
  const account = useAccount();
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
    <ScrollView contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Settings" }} />
      <Text style={styles.heading}>Theme</Text>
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
              style={[styles.theme, chosen && styles.chosen]}
            >
              <View style={[styles.preview, { backgroundColor: t.page }]}>
                {PREVIEW.map((id) => (
                  <Card key={id} id={id} theme={t} colorblind={settings.colorblind} width={72} />
                ))}
              </View>
              <Text style={styles.themeName}>{t.name}</Text>
            </Pressable>
          );
        })}
      </View>
      {TOGGLES.map(({ key, label }) => (
        <View key={key} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Switch
            testID={`toggle-${key}`}
            accessibilityLabel={label}
            value={settings[key]}
            onValueChange={(v) => updateSettings({ [key]: v } as Partial<Settings>)}
          />
        </View>
      ))}
      <View style={styles.row}>
        <Text style={styles.label}>Daily reminder</Text>
        <Switch
          testID="toggle-reminder"
          accessibilityLabel="Daily reminder"
          value={reminder}
          onValueChange={toggleReminder}
        />
      </View>
      <Text style={styles.heading}>Account</Text>
      {account ? (
        <>
          <View style={styles.row}>
            <Text testID="account-username" style={styles.label}>
              {account.username ? `@${account.username}` : "No username yet"}
            </Text>
            <TextButton
              testID="change-username"
              label="Change"
              onPress={() => router.push("/username")}
            />
          </View>
          <TextButton testID="sign-out" label="Sign out" onPress={() => void signOutAccount()} />
          <TextButton testID="delete-account" label="Delete account" onPress={confirmDelete} />
        </>
      ) : (
        <TextButton
          testID="settings-sign-in"
          label="Sign in"
          onPress={() => router.push("/sign-in")}
        />
      )}
      {status !== "" && (
        <Text testID="account-status" style={styles.label}>
          {status}
        </Text>
      )}
    </ScrollView>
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

type TextButtonProps = { label: string; onPress: () => void; testID: string };

function TextButton({ label, onPress, testID }: TextButtonProps) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, gap: 12 },
  heading: { fontSize: 17, fontWeight: "600" },
  themes: { gap: 12 },
  theme: { borderWidth: 2, borderColor: "#d7dbe3", borderRadius: 14, padding: 12, gap: 8 },
  chosen: { borderColor: "#3a5bd9" },
  preview: { flexDirection: "row", gap: 4, padding: 6, borderRadius: 8, alignSelf: "flex-start" },
  themeName: { fontSize: 16, fontWeight: "600" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 4,
  },
  label: { fontSize: 16 },
  link: { color: "#3a5bd9", fontSize: 16 },
});
