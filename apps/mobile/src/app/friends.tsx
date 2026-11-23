import { CameraView, useCameraPermissions } from "expo-camera";
import { Redirect, Stack } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import { useAccount } from "../account";
import { track } from "../analytics";
import { api } from "../api";
import type { Person } from "../components/FriendPicker";
import { addFriend } from "../friends";
import { linkPath, profileUrl } from "../links";

type FriendList = { friends: Person[]; incoming: Person[]; outgoing: Person[] };

const PROFILE_PATH = /^\/u\/([^/]+)$/;

/** Req 28: requests and friends, plus Add by search, QR scan, or my profile link. */
export default function FriendsScreen() {
  const account = useAccount();
  if (!account) return <Redirect href="/sign-in" />;
  return <Friends username={account.username ?? null} />;
}

function Friends({ username }: { username: string | null }) {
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
    <View key={p.uid} testID={`friend-${p.username}`} style={styles.row}>
      <Text style={styles.name}>{p.username ?? "Unnamed player"}</Text>
      <View style={styles.actions}>
        {actions.map(([label, onPress]) => (
          <Button
            key={label}
            testID={`${label.toLowerCase()}-${p.username}`}
            title={label}
            onPress={() => onPress(p)}
          />
        ))}
      </View>
    </View>
  );

  const url = username ? profileUrl(username) : null;
  return (
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: "Friends" }} />
      {status !== "" && (
        <Text testID="friends-status" style={styles.status}>
          {status}
        </Text>
      )}
      {list && list.incoming.length > 0 && <Text style={styles.heading}>Requests</Text>}
      {list?.incoming.map((p) =>
        row(p, [
          ["Accept", accept],
          ["Decline", remove],
        ]),
      )}
      {list && list.outgoing.length > 0 && <Text style={styles.heading}>Sent</Text>}
      {list?.outgoing.map((p) => row(p, [["Cancel", remove]]))}
      <Text style={styles.heading}>Friends</Text>
      {list?.friends.length === 0 && <Text style={styles.line}>No friends yet</Text>}
      {list?.friends.map((p) => row(p, [["Remove", remove]]))}

      <Text style={styles.heading}>Add</Text>
      <TextInput
        testID="friend-search"
        accessibilityLabel="Search usernames"
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Search usernames"
        value={query}
        onChangeText={setQuery}
        style={styles.input}
      />
      {found.map((p) => p.username && row(p, [["Add", (q) => void add(q.username!)]]))}
      <Button
        testID="scan-qr"
        title={scanning ? "Stop scanning" : "Scan QR code"}
        onPress={() => setScanning((on) => !on)}
      />
      {scanning && (
        <Scanner
          onProfile={(name) => {
            setScanning(false);
            void add(name);
          }}
        />
      )}
      {url && (
        <>
          <Button
            testID="share-profile"
            title="Share my link"
            // iOS shows `url` as a link preview; Android only reads `message`.
            onPress={() => void Share.share(Platform.OS === "ios" ? { url } : { message: url })}
          />
          <View testID="profile-qr" style={styles.qr}>
            <QRCode value={url} size={200} />
          </View>
          <Text style={styles.line}>@{username}</Text>
        </>
      )}
    </ScrollView>
  );
}

/** The in-app QR scanner: reports the username of the first profile link it reads. */
function Scanner({ onProfile }: { onProfile: (username: string) => void }) {
  const [permission, request] = useCameraPermissions();
  const done = useRef(false);
  if (!permission) return null;
  if (!permission.granted) {
    return permission.canAskAgain ? (
      <Button title="Allow camera" onPress={() => void request()} />
    ) : (
      <Text style={styles.line}>Camera access is off in Settings</Text>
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
  actions: { flexDirection: "row", gap: 4 },
  camera: { aspectRatio: 1, alignSelf: "stretch" },
  heading: { fontSize: 17, fontWeight: "600", marginTop: 8 },
  input: { borderColor: "#d7dbe3", borderRadius: 8, borderWidth: 1, fontSize: 16, padding: 10 },
  line: { fontSize: 16, textAlign: "center" },
  name: { flex: 1, fontSize: 16 },
  qr: { alignSelf: "center", backgroundColor: "#fff", padding: 12 },
  row: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  screen: { gap: 8, padding: 16 },
  status: { fontSize: 16, textAlign: "center" },
});
