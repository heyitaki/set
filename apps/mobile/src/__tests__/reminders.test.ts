import { dailySeed } from "@trios/core";
import * as Notifications from "expo-notifications";
import { localDate, saveResult } from "../db";
import { reminderTimes, scheduleReminders, setReminderEnabled } from "../notifications";

// 08:00 local, before today's 10:00 reminder.
const NOW = new Date(2026, 10, 23, 8);
const at10 = (dayOffset: number) => new Date(2026, 10, 23 + dayOffset, 10);
const days = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => at10(from + i));

const scheduledIds = async () =>
  (await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier).sort();

test("reminders cover the next 7 days at 10:00 and skip today once its daily is played", () => {
  expect(reminderTimes(NOW, () => false)).toEqual(days(0, 6));
  const todays = dailySeed(at10(0));
  expect(reminderTimes(NOW, (seed) => seed === todays)).toEqual(days(1, 6));
  // Past 10:00, today's reminder has already fired.
  expect(reminderTimes(new Date(2026, 10, 23, 11), () => false)).toEqual(days(1, 6));
});

test("rescheduling after the daily drops today's reminder and keeps the rest", async () => {
  await scheduleReminders(NOW);
  const all = days(0, 6).map((d) => `daily-reminder-${localDate(d)}`);
  expect(await scheduledIds()).toEqual(all);

  saveResult({
    challengeId: null,
    durationMs: 30_000,
    events: [],
    id: "daily-1",
    localDate: localDate(NOW),
    meanMs: null,
    misses: 0,
    mode: "daily",
    score: 30_000,
    seed: dailySeed(at10(0)),
    startedAt: NOW.getTime(),
    uid: null,
  });
  await scheduleReminders(NOW);
  expect(await scheduledIds()).toEqual(all.slice(1));

  // The Settings toggle off cancels every reminder.
  await setReminderEnabled(false);
  expect(await scheduledIds()).toEqual([]);
});
