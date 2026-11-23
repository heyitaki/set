// In-memory stand-in for expo-notifications: permission granted, schedules kept in a map.
const scheduled = new Map<string, unknown>();
const subscription = { remove: jest.fn() };

export const SchedulableTriggerInputTypes = { DATE: "date" };
export const addNotificationResponseReceivedListener = jest.fn(() => subscription);
export const cancelScheduledNotificationAsync = jest.fn(
  async (id: string) => void scheduled.delete(id),
);
export const getAllScheduledNotificationsAsync = jest.fn(async () =>
  [...scheduled.keys()].map((identifier) => ({ identifier })),
);
export const getExpoPushTokenAsync = jest.fn(async () => ({
  data: "ExponentPushToken[test]",
  type: "expo",
}));
export const getLastNotificationResponseAsync = jest.fn(async () => null);
export const getPermissionsAsync = jest.fn(async () => ({ canAskAgain: false, granted: true }));
export const requestPermissionsAsync = jest.fn(async () => ({ canAskAgain: false, granted: true }));
export const scheduleNotificationAsync = jest.fn(
  async (r: { identifier: string; trigger: unknown }) => {
    scheduled.set(r.identifier, r.trigger);
    return r.identifier;
  },
);
export const setNotificationHandler = jest.fn();
