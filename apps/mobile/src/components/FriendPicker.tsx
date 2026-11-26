import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { Button, Icon, ListRow, ListSection, space, typography, useColors } from "../ui";

export type Person = { uid: string; username: string | null };

type Props = {
  /** Called with the chosen uids; resolves to the status line shown after sending. */
  onSend: (uids: string[]) => Promise<string>;
  testID: string;
};

/** Multi-select over accepted friends, for challenge sends (req 15) and room invites (req 28). */
export function FriendPicker({ onSend, testID }: Props) {
  const colors = useColors();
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
      {friends === null ? (
        <ActivityIndicator size="small" color={colors.secondaryLabel} />
      ) : (
        <ListSection>
          {friends.length === 0 && <ListRow title="No friends yet" />}
          {friends.map((f) => (
            <ListRow
              key={f.uid}
              testID={`pick-${f.username}`}
              title={f.username ?? "Deleted player"}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: chosen.has(f.uid) }}
              onPress={() => toggle(f.uid)}
              accessory={chosen.has(f.uid) && <Icon name="checkmark" />}
            />
          ))}
        </ListSection>
      )}
      <View style={styles.action}>
        <Button testID={testID} title="Send" disabled={chosen.size === 0} onPress={send} />
      </View>
      {status !== "" && (
        <Text
          testID="send-status"
          style={[typography.footnote, styles.status, { color: colors.secondaryLabel }]}
        >
          {status}
        </Text>
      )}
    </View>
  );
}

export const sentTo = (n: number) => `Sent to ${n} ${n === 1 ? "friend" : "friends"}`;

const styles = StyleSheet.create({
  action: { marginHorizontal: space.lg },
  picker: { alignSelf: "stretch", gap: space.md },
  status: { textAlign: "center", marginHorizontal: space.lg },
});
