import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MODE_TITLES, typeName } from "../modes";

/** Req 13: "Practice this" launches a find-all or third-card drill targeting `mask`. */
export function PracticeCard({ mask, title }: { mask: number; title?: string }) {
  return (
    <View testID={`practice-${mask}`} style={styles.card}>
      {title && <Text style={styles.title}>{title}</Text>}
      <Text style={styles.line}>{typeName(mask)}</Text>
      {(["findall", "third"] as const).map((mode) => (
        <Pressable
          key={mode}
          testID={`practice-${mask}-${mode}`}
          accessibilityRole="button"
          onPress={() => router.push(`/start/${mode}?mask=${mask}`)}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Practice this: {MODE_TITLES[mode]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: "#222", borderRadius: 10, padding: 10 },
  buttonText: { color: "#fff", fontWeight: "600", textAlign: "center" },
  card: {
    alignSelf: "stretch",
    borderColor: "#222",
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    padding: 12,
  },
  line: { fontSize: 16 },
  title: { fontSize: 16, fontWeight: "600" },
});
