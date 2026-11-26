import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { requireSignIn } from "../../challenges";
import { addFriend } from "../../friends";
import { Button, Icon, Screen, space, typography, useColors } from "../../ui";

/** A profile link `/u/<username>` (req 28): send that player a friend request. */
export default function ProfileLink() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const colors = useColors();
  const [status, setStatus] = useState("");
  const add = async () => {
    if (requireSignIn()) setStatus(await addFriend(username));
  };
  return (
    <Screen contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Player" }} />
      <Icon name="person.crop.circle.fill" size={64} color={colors.secondaryLabel} />
      <Text
        testID="profile-username"
        style={[typography.title2, styles.center, { color: colors.label }]}
      >
        @{username}
      </Text>
      <Button testID="add-friend" title="Add friend" icon="person.badge.plus" onPress={add} />
      {status !== "" && (
        <Text
          testID="add-friend-status"
          style={[typography.footnote, styles.center, { color: colors.secondaryLabel }]}
        >
          {status}
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: "center" },
  screen: {
    alignItems: "center",
    flexGrow: 1,
    gap: space.lg,
    justifyContent: "center",
    padding: space.xl,
  },
});
