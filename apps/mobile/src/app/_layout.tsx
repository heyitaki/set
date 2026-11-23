import "../crypto";
// partysocket extends EventTarget, which Hermes may lack; this only fills it in when missing.
import "partysocket/event-target-polyfill";
import { router, Stack, usePathname } from "expo-router";
import { useEffect } from "react";
import { startAccount, useAccount } from "../account";
import { startNotifications } from "../notifications";

export default function RootLayout() {
  const account = useAccount();
  const pathname = usePathname();
  useEffect(() => startAccount(), []);
  useEffect(() => startNotifications(), []);
  // req 26: a signed-in account without a username must pick one before anything else.
  useEffect(() => {
    if (account?.username === null && pathname !== "/username") router.push("/username");
  }, [account?.username, pathname]);
  return <Stack />;
}
