import "../crypto";
import "../websocket-events";
import { HotUpdater } from "@hot-updater/react-native";
import { DefaultTheme, router, Stack, ThemeProvider, usePathname } from "expo-router";
import { useEffect, useMemo } from "react";
import { startAccount, useAccount } from "../account";
import { track } from "../analytics";
import { APP_NAME, HOT_UPDATER_API_KEY, HOT_UPDATER_URL } from "../config";
import { startNotifications } from "../notifications";
import { applyAppearance } from "../settings";
import { ACTION_INK, DARK, useAccents, useColors } from "../ui";

// Put Home beneath deep links so Results and Daily always have a way back.
export const unstable_settings = { anchor: "index" };

applyAppearance();

// Screens with the falling-card backdrop: a clear bar lets the cards pass behind it from the top of
// the screen. Content still starts below it, unlike with headerTransparent.
const CLEAR_HEADER = ["daily", "play", "r/[code]", "results/[id]", "start/[mode]"];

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

  // The background fills every screen and, below iOS 26, the strip behind a clear header.
  const theme = useMemo(
    () => ({
      ...DefaultTheme,
      dark: colors === DARK,
      colors: { ...DefaultTheme.colors, background: colors.groupedBackground },
    }),
    [colors],
  );

  return (
    <ThemeProvider value={theme}>
      <Stack
        screenOptions={{
          // View-controller status bars belong to the native stack, including restoration after games.
          statusBarHidden: false,
          statusBarStyle: colors === DARK ? "light" : "dark",

          // Keep content below the navigation bar, not under iOS 26 Liquid Glass.
          headerTransparent: false,
          headerShadowVisible: false,
          headerLargeTitleShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
          headerStyle: { backgroundColor: colors.groupedBackground },
          headerTintColor: tint,
          headerTitleStyle: { color: colors.label },
        }}
      >
        {/* Home draws its own header row; the title names it in other screens' back buttons. */}
        <Stack.Screen name="index" options={{ headerShown: false, title: APP_NAME }} />
        {CLEAR_HEADER.map((name) => (
          <Stack.Screen
            key={name}
            name={name}
            options={{ headerStyle: { backgroundColor: "transparent" } }}
          />
        ))}
      </Stack>
    </ThemeProvider>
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
