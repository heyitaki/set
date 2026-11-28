import "../crypto";
import "../websocket-events";
import { HotUpdater } from "@hot-updater/react-native";
import { router, Stack, usePathname } from "expo-router";
import { useEffect } from "react";
import { startAccount, useAccount } from "../account";
import { track } from "../analytics";
import { APP_NAME, HOT_UPDATER_API_KEY, HOT_UPDATER_URL } from "../config";
import { startNotifications } from "../notifications";
import { applyAppearance } from "../settings";
import { ACTION_INK, DARK, useAccents, useColors } from "../ui";

applyAppearance();

function RootLayout() {
  const colors = useColors();
  const tint = useAccents().text[ACTION_INK];
  const account = useAccount();
  const pathname = usePathname();
  useEffect(() => startAccount(), []);
  useEffect(() => track("app_open"), []);
  useEffect(() => startNotifications(), []);
  // req 26: a signed-in account without a username must pick one before anything else.
  useEffect(() => {
    if (account?.username === null && pathname !== "/username") router.push("/username");
  }, [account?.username, pathname]);

  return (
    <Stack
      screenOptions={{
        // View-controller status bars belong to the native stack, including restoration after games.
        statusBarHidden: false,
        statusBarStyle: colors === DARK ? "light" : "dark",

        // Keep iOS 26 Liquid Glass headers opaque so content stays below the navigation bar.
        headerTransparent: false,
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerBackButtonDisplayMode: "minimal",
        headerStyle: { backgroundColor: colors.groupedBackground },
        headerTintColor: tint,
        headerTitleStyle: { color: colors.label },
        contentStyle: { backgroundColor: colors.groupedBackground },
      }}
    >
      {/* Home draws its own header row; the title names it in other screens' back buttons. */}
      <Stack.Screen name="index" options={{ headerShown: false, title: APP_NAME }} />
    </Stack>
  );
}

// Req 41: OTA update checks send the client API key, and are skipped when the
// update server URL or the key is empty. A new bundle downloads in the background
// and runs at the next cold start; native crash recovery rolls back one that
// crashes before its first screen.
export default HOT_UPDATER_URL && HOT_UPDATER_API_KEY
  ? HotUpdater.init({
      baseURL: HOT_UPDATER_URL,
      requestHeaders: { "x-api-key": HOT_UPDATER_API_KEY },
    }).wrap({ updateStrategy: "fingerprint" })(RootLayout)
  : RootLayout;
