import "../crypto";
import "../websocket-events";
import { HotUpdater } from "@hot-updater/react-native";
import { router, Stack, usePathname } from "expo-router";
import { useEffect } from "react";
import { startAccount, useAccount } from "../account";
import { track } from "../analytics";
import { APP_NAME, HOT_UPDATER_API_KEY, HOT_UPDATER_URL } from "../config";
import { startNotifications } from "../notifications";

function RootLayout() {
  const account = useAccount();
  const pathname = usePathname();
  useEffect(() => startAccount(), []);
  useEffect(() => track("app_open"), []);
  useEffect(() => startNotifications(), []);
  // req 26: a signed-in account without a username must pick one before anything else.
  useEffect(() => {
    if (account?.username === null && pathname !== "/username") router.push("/username");
  }, [account?.username, pathname]);
  // On iOS 26 the default header is a transparent Liquid Glass bar that screens draw under;
  // every screen here is laid out for an opaque header.
  return (
    <Stack screenOptions={{ headerTransparent: false }}>
      {/* Home draws its own header row; the title names it in other screens' back buttons. */}
      <Stack.Screen name="index" options={{ headerShown: false, title: APP_NAME }} />
    </Stack>
  );
}

// Req 41: OTA update checks send the client API key, and are skipped when the
// update server URL or the key is empty.
export default HOT_UPDATER_URL && HOT_UPDATER_API_KEY
  ? HotUpdater.init({
      baseURL: HOT_UPDATER_URL,
      requestHeaders: { "x-api-key": HOT_UPDATER_API_KEY },
    }).wrap({ updateStrategy: "appVersion" })(RootLayout)
  : RootLayout;
