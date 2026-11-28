import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { api } from "../api";
import { plural } from "../modes";
import {
  ACTION_INK,
  Button,
  Icon,
  ListRow,
  ListSection,
  space,
  typography,
  useAccents,
  useColors,
} from "../ui";

export type Person = { uid: string; username: string | null };

type Props = {
  /** Called with the chosen uids; resolves to the status line shown after sending. */
  onSend: (uids: string[]) => Promise<string>;
  testID: string;
  header?: string;
  /** Uids to leave out, such as friends already seated in the room. */
  exclude?: readonly string[];
};

/** Multi-select over accepted friends, for challenge sends (req 15) and room invites (req 28). */
export function FriendPicker({ onSend, testID, header, exclude = [] }: Props) {
  const colors = useColors();
  const accents = useAccents();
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
  const shown = (friends ?? []).filter((f) => !exclude.includes(f.uid));
  // Only visible rows count: a chosen friend who takes a seat meanwhile drops out of the send.
  const picked = shown.filter((f) => chosen.has(f.uid)).map((f) => f.uid);
  const send = async () => {
    try {
      setStatus(await onSend(picked));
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
        <ListSection header={header}>
          {shown.length === 0 && (
            <ListRow
              title={friends.length === 0 ? "No friends yet" : "All your friends are here"}
            />
          )}
          {shown.map((f) => (
            <ListRow
              key={f.uid}
              testID={`pick-${f.username}`}
              title={f.username ?? "Deleted player"}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: chosen.has(f.uid) }}
              onPress={() => toggle(f.uid)}
              // An empty ring until chosen, so the rows read as a checklist before any tap.
              accessory={
                chosen.has(f.uid) ? (
                  <Icon name="checkmark.circle.fill" size={22} color={accents.text[ACTION_INK]} />
                ) : (
                  <Icon name="circle" size={22} color={colors.tertiaryLabel} />
                )
              }
            />
          ))}
        </ListSection>
      )}
      <View style={styles.action}>
        <Button testID={testID} title="Send" disabled={picked.length === 0} onPress={send} />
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

export const sentTo = (n: number) => `Sent to ${plural(n, "friend")}`;

const styles = StyleSheet.create({
  action: { marginHorizontal: space.lg },
  picker: { alignSelf: "stretch", gap: space.md },
  status: { textAlign: "center", marginHorizontal: space.lg },
});
