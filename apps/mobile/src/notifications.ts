import { dailySeed } from "@set/core";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import Storage from "expo-sqlite/kv-store";
import { AppState } from "react-native";
import { api } from "./api";
import { currentUid } from "./auth";
import { EXPO_PROJECT_ID } from "./config";
import { hasPlayed, localDate } from "./db";

const REMINDER_DAYS = 7;
const REMINDER_HOUR = 10;
const REMINDER_ID = "daily-reminder-";
// Its own key, outside `settings`: the reminder also needs notification permission.
const REMINDER_KEY = "dailyReminder";

/** The data payload of the server's pushes (req 29) and of the local reminder. */
type NotificationData =
  | { challengeId: string; type: "challenge_beaten" | "challenge_received" }
  | { code: string; type: "room_invite" }
  | { type: "daily" }
  | { type: "friend_accept" | "friend_request"; uid: string };

let pushToken: string | null = null;
let lastHandled: string | null = null;
let reminderRun: Promise<void> = Promise.resolve();

/**
 * Req 29's reminder times: 10:00 local on each of the next 7 days, skipping any whose
 * daily (the UTC date at that moment) is already played, which covers today once played.
 */
export function reminderTimes(now: Date, played: (seed: string) => boolean): Date[] {
  const times: Date[] = [];
  for (let day = 0; day < REMINDER_DAYS; day++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, REMINDER_HOUR);
    if (at > now && !played(dailySeed(at))) times.push(at);
  }
  return times;
}

/** The Settings toggle; on by default, effective once permission is granted (req 29). */
export function reminderEnabled(): boolean {
  return Storage.getItemSync(REMINDER_KEY) !== "off";
}

export function setReminderEnabled(on: boolean): Promise<void> {
  Storage.setItemSync(REMINDER_KEY, on ? "on" : "off");
  return on ? allowed().then(() => scheduleReminders()) : scheduleReminders();
}

/** Permission status, prompting once while iOS still allows asking. */
async function allowed(): Promise<boolean> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted || !p.canAskAgain) return p.granted;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/**
 * Replaces the scheduled reminders with fresh ones. Runs are chained so overlapping
 * calls (app open, a finished daily) never interleave their cancel and schedule steps.
 */
export function scheduleReminders(now = new Date()): Promise<void> {
  const run = async () => {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      if (n.identifier.startsWith(REMINDER_ID)) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
      }
    }
    if (!reminderEnabled() || !(await Notifications.getPermissionsAsync()).granted) return;
    const uid = currentUid();
    for (const date of reminderTimes(now, (seed) => hasPlayed(seed, uid))) {
      await Notifications.scheduleNotificationAsync({
        content: {
          body: "Today's daily puzzle is waiting",
          data: { type: "daily" } satisfies NotificationData,
          title: "Daily puzzle",
        },
        identifier: REMINDER_ID + localDate(date),
        trigger: { date, type: Notifications.SchedulableTriggerInputTypes.DATE },
      });
    }
  };
  reminderRun = reminderRun.then(run, run);
  return reminderRun;
}

/** Registers this device for `uid`'s pushes; a no-op without an Expo project id (req 29). */
export async function registerPush(uid: string): Promise<void> {
  if (!EXPO_PROJECT_ID || !(await allowed())) return;
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: EXPO_PROJECT_ID });
    await api("/push-tokens", { body: { token: data }, method: "PUT", uid });
    pushToken = data;
  } catch {
    // Offline or no APNs entitlement: the next sign-in or app open retries.
  }
}

/** Before sign-out, so the device stops getting the account's pushes. */
export async function unregisterPush(): Promise<void> {
  if (!pushToken) return;
  try {
    await api("/push-tokens", { body: { token: pushToken }, method: "DELETE" });
    pushToken = null;
  } catch {
    // The server drops the token when Expo next reports it unregistered or it re-registers.
  }
}

function openNotification(response: Notifications.NotificationResponse) {
  const { content, identifier } = response.notification.request;
  // The launch response can arrive both from the listener and the startup lookup.
  if (identifier === lastHandled) return;
  lastHandled = identifier;
  const data = content.data as NotificationData | null;
  switch (data?.type) {
    case "challenge_beaten":
    case "challenge_received":
      router.push(`/c/${encodeURIComponent(data.challengeId)}`);
      return;
    case "daily":
      router.push("/daily");
      return;
    case "friend_accept":
    case "friend_request":
      router.push("/friends");
      return;
    case "room_invite":
      router.push(`/r/${encodeURIComponent(data.code)}`);
      return;
  }
}

/** For the app's lifetime: shows pushes in the foreground, opens tapped ones, and reschedules reminders on every app open. */
export function startNotifications(): () => void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  const tapped = Notifications.addNotificationResponseReceivedListener(openNotification);
  void Notifications.getLastNotificationResponseAsync().then((r) => r && openNotification(r));
  const resumed = AppState.addEventListener("change", (s) => {
    if (s === "active") void scheduleReminders();
  });
  void allowed().then(() => scheduleReminders());
  return () => {
    tapped.remove();
    resumed.remove();
  };
}
