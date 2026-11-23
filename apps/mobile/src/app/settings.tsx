import { router, Stack } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useAccount } from "../account";
import { signOut } from "../auth";
import { Card } from "../components/Card";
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
          <TextButton testID="sign-out" label="Sign out" onPress={() => void signOut()} />
        </>
      ) : (
        <TextButton
          testID="settings-sign-in"
          label="Sign in"
          onPress={() => router.push("/sign-in")}
        />
      )}
    </ScrollView>
  );
}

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
