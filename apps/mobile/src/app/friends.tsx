import { CameraView, useCameraPermissions } from "expo-camera";
import { Redirect, Stack } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { useAccount } from "../account";
import { track } from "../analytics";
import { api } from "../api";
import type { Person } from "../components/FriendPicker";
import { addFriend } from "../friends";
import { linkPath, profileUrl } from "../links";
import {
  Button,
  Input,
  ListRow,
  ListSection,
  radius,
  Screen,
  space,
  typography,
  useColors,
} from "../ui";
import { LIGHT } from "../ui/colors";

type FriendList = { friends: Person[]; incoming: Person[]; outgoing: Person[] };

const PROFILE_PATH = /^\/u\/([^/]+)$/;

/** Req 28: requests and friends, plus Add by search, QR scan, or my profile link. */
export default function FriendsScreen() {
  const account = useAccount();
  // undefined: Firebase has not restored the session yet; redirecting now would drop the link.
  if (account === undefined) return null;
  if (!account) return <Redirect href="/sign-in" />;
  return <Friends username={account.username ?? null} />;
}

function Friends({ username }: { username: string | null }) {
  const colors = useColors();
  const [list, setList] = useState<FriendList | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Person[]>([]);
  const [status, setStatus] = useState("");
  const [scanning, setScanning] = useState(false);

  const reload = useCallback(() => {
    api<FriendList>("/friends").then(setList, () => setStatus("Couldn't load friends"));
  }, []);
  useEffect(reload, [reload]);

  useEffect(() => {
    const q = query.trim().toLowerCase();
    if (!/^[a-z0-9_]{1,20}$/.test(q)) return setFound([]);
    let live = true;
    api<{ users: Person[] }>(`/users/search?q=${encodeURIComponent(q)}`).then(
      (r) => live && setFound(r.users),
      () => live && setFound([]),
    );
    return () => {
      live = false;
    };
  }, [query]);

  const add = async (name: string) => {
    setStatus(await addFriend(name));
    reload();
  };
  const act = async (path: string, method: string, onDone?: () => void) => {
    try {
      await api(path, { method });
      onDone?.();
    } catch {
      setStatus("Couldn't update, try again");
    }
    reload();
  };
  const accept = (p: Person) =>
    act(`/friends/${encodeURIComponent(p.uid)}/accept`, "POST", () => track("friend_added"));
  const remove = (p: Person) => act(`/friends/${encodeURIComponent(p.uid)}`, "DELETE");

  const row = (p: Person, actions: [string, (p: Person) => void][]) => (
    <ListRow
      key={p.uid}
      testID={`friend-${p.username}`}
      title={p.username ?? "Unnamed player"}
      style={styles.actionRow}
      accessory={
        <View style={styles.actions}>
          {actions.map(([label, onPress]) => (
            <Button
              key={label}
              testID={`${label.toLowerCase()}-${p.username}`}
              title={label}
              variant="plain"
              size="small"
              inline
              onPress={() => onPress(p)}
            />
          ))}
        </View>
      }
    />
  );

  const url = username ? profileUrl(username) : null;
  return (
    <Screen contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "Friends", headerLargeTitle: true }} />
      {url && (
        <View style={[styles.profile, { backgroundColor: colors.groupedCell }]}>
          <View testID="profile-qr">
            <QRCode
              value={url}
              size={200}
              color={LIGHT.label}
              backgroundColor={LIGHT.groupedCell}
              quietZone={space.lg}
            />
          </View>
          <Text style={[typography.subheadline, { color: colors.label }]}>@{username}</Text>
        </View>
      )}
      <View style={styles.profileActions}>
        {url && (
          <Button
            testID="share-profile"
            title="Share profile"
            icon="square.and.arrow.up"
            variant="secondary"
            inline
            onPress={() => void Share.share({ url })}
          />
        )}
        <Button
          testID="scan-qr"
          title={scanning ? "Stop scanning" : "Scan QR"}
          icon="qrcode.viewfinder"
          variant="secondary"
          inline
          onPress={() => setScanning((on) => !on)}
        />
      </View>
      {scanning && (
        <Scanner
          onProfile={(name) => {
            setScanning(false);
            void add(name);
          }}
        />
      )}
      <View style={styles.inset}>
        <Input
          testID="friend-search"
          accessibilityLabel="Search usernames"
          search
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Search usernames"
          value={query}
          onChangeText={setQuery}
        />
      </View>
      {status !== "" && (
        <Text
          testID="friends-status"
          style={[typography.footnote, styles.note, { color: colors.secondaryLabel }]}
        >
          {status}
        </Text>
      )}
      {found.length > 0 && (
        <ListSection header="Add">
          {found.map((p) => p.username && row(p, [["Add", (q) => void add(q.username!)]]))}
        </ListSection>
      )}
      {list && list.incoming.length > 0 && (
        <ListSection header="Requests">
          {list.incoming.map((p) =>
            row(p, [
              ["Accept", accept],
              ["Decline", remove],
            ]),
          )}
        </ListSection>
      )}
      {list && list.outgoing.length > 0 && (
        <ListSection header="Sent">
          {list.outgoing.map((p) => row(p, [["Cancel", remove]]))}
        </ListSection>
      )}
      <ListSection header="Friends">
        {list?.friends.length === 0 && <ListRow title="No friends yet" />}
        {list?.friends.map((p) => row(p, [["Remove", remove]]))}
      </ListSection>
    </Screen>
  );
}

/** The in-app QR scanner: reports the username of the first profile link it reads. */
function Scanner({ onProfile }: { onProfile: (username: string) => void }) {
  const colors = useColors();
  const [permission, request] = useCameraPermissions();
  const done = useRef(false);
  if (!permission) return null;
  if (!permission.granted) {
    return permission.canAskAgain ? (
      <View style={styles.inset}>
        <Button title="Allow camera" onPress={() => void request()} />
      </View>
    ) : (
      <Text style={[typography.body, styles.note, { color: colors.secondaryLabel }]}>
        Camera access is off in Settings
      </Text>
    );
  }
  return (
    <CameraView
      testID="qr-camera"
      style={styles.camera}
      barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
      onBarcodeScanned={({ data }) => {
        const m = PROFILE_PATH.exec(linkPath(data));
        if (!m || done.current) return;
        done.current = true;
        onProfile(decodeURIComponent(m[1]));
      }}
    />
  );
}

const styles = StyleSheet.create({
  actionRow: { paddingVertical: space.xs },

  // Keep the buttons' expanded touch targets inside their parent.
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    flexShrink: 1,
    justifyContent: "flex-end",
    paddingVertical: space.md / 2,
  },
  camera: { aspectRatio: 1, alignSelf: "stretch", marginHorizontal: space.lg },
  inset: { marginHorizontal: space.lg },
  note: { textAlign: "center", marginHorizontal: space.lg },
  profile: {
    alignItems: "center",
    marginHorizontal: space.lg,
    padding: space.lg,
    gap: space.md,
    borderRadius: radius.cell,
  },
  profileActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space.sm,
    marginHorizontal: space.lg,
  },
  screen: { paddingTop: space.lg, gap: space.xl },
});
