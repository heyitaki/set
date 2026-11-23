import "../crypto";
// partysocket extends EventTarget, which Hermes may lack; this only fills it in when missing.
import "partysocket/event-target-polyfill";
import { HotUpdater } from "@hot-updater/react-native";
import { router, Stack, usePathname } from "expo-router";
import { useEffect } from "react";
import { startAccount, useAccount } from "../account";
import { track } from "../analytics";
import { HOT_UPDATER_API_KEY, HOT_UPDATER_URL } from "../config";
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
  return <Stack />;
}

// Req 41: OTA update checks send the client API key, and are skipped when the
// update server URL or the key is empty.
export default HOT_UPDATER_URL && HOT_UPDATER_API_KEY
  ? HotUpdater.init({
      baseURL: HOT_UPDATER_URL,
      requestHeaders: { "x-api-key": HOT_UPDATER_API_KEY },
    }).wrap({ updateStrategy: "appVersion" })(RootLayout)
  : RootLayout;
