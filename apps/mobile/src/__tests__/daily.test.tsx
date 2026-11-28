import * as fb from "@react-native-firebase/auth";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { AppState, Text as MockText } from "react-native";
import { startAccount } from "../account";
import DailyScreen from "../app/daily";
import { formatTime } from "../dates";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    Link: ({ children, testID }: { children: string; testID?: string }) => (
      <MockText testID={testID}>{children}</MockText>
    ),
    Stack: { Screen: () => null },
    router: { push: jest.fn() },
    useIsFocused: () => true,
    // Focus once on mount, like a freshly opened screen.
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});

const { mockAuthState } =
  fb as unknown as typeof import("../../__mocks__/@react-native-firebase/auth");

afterEach(() => jest.useRealTimers());

test("across UTC midnight the screen moves to today on foregrounding and on Play", async () => {
  jest.useFakeTimers({ now: new Date("2026-11-23T23:59:00Z") });
  const listeners: ((s: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, l) => {
    listeners.push(l as (s: string) => void);
    return { remove: () => {} };
  });
  const paths: string[] = [];
  global.fetch = (async (url: string) => {
    if (url.includes("/daily/")) paths.push(url.replace(/^.*(?=\/daily\/)/, ""));
    return Response.json([]);
  }) as unknown as typeof fetch;
  mockAuthState.setUser("me");
  const stop = startAccount();
  await render(<DailyScreen />);
  // The title is the local date (4 PM in Los Angeles is UTC midnight); the board is the UTC day's.
  const at4 = formatTime(new Date("2026-11-24T00:00:00Z"));
  expect(screen.getByText("Nov 23")).toBeTruthy();
  expect(screen.getByText(`Next puzzle today at ${at4}`)).toBeTruthy();
  expect(paths.at(-1)).toBe("/daily/2026-11-23/leaderboard");

  jest.setSystemTime(new Date("2026-11-24T00:01:00Z"));
  await act(async () => listeners.forEach((l) => l("active")));
  expect(screen.getByText("Nov 23")).toBeTruthy();
  expect(screen.getByText(`Next puzzle tomorrow at ${at4}`)).toBeTruthy();
  expect(paths.at(-1)).toBe("/daily/2026-11-24/leaderboard");

  // Past local midnight: the same board, a new local date.
  jest.setSystemTime(new Date("2026-11-24T09:00:00Z"));
  await act(async () => listeners.forEach((l) => l("active")));
  expect(screen.getByText("Nov 24")).toBeTruthy();
  expect(screen.getByText(`Next puzzle today at ${at4}`)).toBeTruthy();

  jest.setSystemTime(new Date("2026-11-25T00:01:00Z"));
  await fireEvent.press(screen.getByTestId("daily-play"));
  expect(paths.at(-1)).toBe("/daily/2026-11-25/leaderboard");
  stop();
  expect(router.push).toHaveBeenCalledWith("/solo/daily");
});
