import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { AppState, Text as MockText } from "react-native";
import DailyScreen from "../app/daily";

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

afterEach(() => jest.useRealTimers());

test("across UTC midnight the screen moves to today on foregrounding and on Play", async () => {
  jest.useFakeTimers({ now: new Date("2026-11-23T23:59:00Z") });
  const listeners: ((s: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, l) => {
    listeners.push(l as (s: string) => void);
    return { remove: () => {} };
  });
  await render(<DailyScreen />);
  expect(screen.getByText("2026-11-23 UTC")).toBeTruthy();

  jest.setSystemTime(new Date("2026-11-24T00:01:00Z"));
  await act(async () => listeners.forEach((l) => l("active")));
  expect(screen.getByText("2026-11-24 UTC")).toBeTruthy();

  jest.setSystemTime(new Date("2026-11-25T00:01:00Z"));
  await fireEvent.press(screen.getByTestId("daily-play"));
  expect(screen.getByText("2026-11-25 UTC")).toBeTruthy();
  expect(router.push).toHaveBeenCalledWith("/solo/daily");
});
