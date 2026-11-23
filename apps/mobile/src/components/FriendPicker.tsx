import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../api";

export type Person = { uid: string; username: string | null };

type Props = {
  /** Called with the chosen uids; resolves to the status line shown after sending. */
  onSend: (uids: string[]) => Promise<string>;
  testID: string;
};

/** Multi-select over accepted friends, for challenge sends (req 15) and room invites (req 28). */
export function FriendPicker({ onSend, testID }: Props) {
  const [friends, setFriends] = useState<Person[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState("");

  useEffect(() => {
    api<{ friends: Person[] }>("/friends").then(
      (r) => setFriends(r.friends),
      () => setFriends([]),
    );
  }, []);

  const toggle = (uid: string) =>
    setChosen((s) => {
      const next = new Set(s);
      if (!next.delete(uid)) next.add(uid);
      return next;
    });
  const send = async () => {
    try {
      setStatus(await onSend([...chosen]));
      setChosen(new Set());
    } catch {
      setStatus("Couldn't send, try again");
    }
  };

  return (
    <View style={styles.picker}>
      {friends?.length === 0 && <Text style={styles.line}>No friends yet</Text>}
      {friends?.map((f) => (
        <Pressable
          key={f.uid}
          testID={`pick-${f.username}`}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: chosen.has(f.uid) }}
          onPress={() => toggle(f.uid)}
          style={[styles.row, chosen.has(f.uid) && styles.rowOn]}
        >
          <Text style={styles.line}>{f.username}</Text>
        </Pressable>
      ))}
      <Pressable
        testID={testID}
        accessibilityRole="button"
        disabled={chosen.size === 0}
        onPress={send}
        style={[styles.button, chosen.size === 0 && styles.disabled]}
      >
        <Text style={styles.buttonText}>Send</Text>
      </Pressable>
      {status !== "" && (
        <Text testID="send-status" style={styles.line}>
          {status}
        </Text>
      )}
    </View>
  );
}

export const sentTo = (n: number) => `Sent to ${n} ${n === 1 ? "friend" : "friends"}`;

const styles = StyleSheet.create({
  button: { alignSelf: "stretch", backgroundColor: "#222", borderRadius: 12, padding: 16 },
  buttonText: { color: "#fff", fontSize: 18, fontWeight: "600", textAlign: "center" },
  disabled: { opacity: 0.4 },
  line: { fontSize: 18, textAlign: "center" },
  picker: { alignSelf: "stretch", gap: 12 },
  row: { alignSelf: "stretch", borderRadius: 8, padding: 12 },
  rowOn: { backgroundColor: "#eef3ff" },
});
