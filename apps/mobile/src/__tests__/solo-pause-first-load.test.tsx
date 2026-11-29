import { act, cleanup, render, screen } from "@testing-library/react-native";
import * as React from "react";
import * as Native from "react-native";
import type * as SoloRoute from "../app/solo/[mode]";
import type * as Clock from "../clock";

jest.mock("expo-router", () => ({
  Redirect: () => null,
  Stack: { Screen: () => null },
  router: { back: jest.fn(), replace: jest.fn() },
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ mode: "trial60", seed: "trial60:ABCDEFGHJKMN" }),
}));

// Each case loads the clock fresh, as a lazily loaded route does, keeping the renderer's React and
// React Native.
jest.doMock("react", () => React);
jest.doMock("react-native", () => Native);
const currentState = Object.getOwnPropertyDescriptor(Native.AppState, "currentState")!;

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  Object.defineProperty(Native.AppState, "currentState", currentState);
  jest.useRealTimers();
});

test.each(["inactive", "background", "unknown", "active", null])(
  "a clock first loaded with AppState %s starts paused only for a known pause",
  async (initial) => {
    jest.useFakeTimers();
    await act(() => jest.advanceTimersByTime(1234));
    Object.defineProperty(Native.AppState, "currentState", {
      configurable: true,
      value: initial,
    });
    const listeners: ((s: Native.AppStateStatus) => void)[] = [];
    jest.spyOn(Native.AppState, "addEventListener").mockImplementation((_, fn) => {
      listeners.push(fn);
      return { remove: () => {} } as Native.NativeEventSubscription;
    });
    let clock!: typeof Clock;
    let SoloScreen!: typeof SoloRoute.default;
    jest.isolateModules(() => {
      clock = jest.requireActual<typeof Clock>("../clock");
      SoloScreen = jest.requireActual<typeof SoloRoute>("../app/solo/[mode]").default;
    });
    const start = clock.activeNow();
    await render(<SoloScreen />);
    const paused = initial === "inactive" || initial === "background";
    expect(!!screen.queryByTestId("pause-cover")).toBe(paused);
    await act(() => jest.advanceTimersByTime(20_000));
    expect(clock.activeNow() - start).toBe(paused ? 0 : 20_000);
    expect(screen.getByTestId("game-clock", { includeHiddenElements: true })).toHaveTextContent(
      paused ? "1:00" : "0:40",
    );
    if (!paused) return;
    // The first change event after load ends the pause it began in.
    await act(() => listeners.forEach((fn) => fn("active")));
    expect(screen.queryByTestId("pause-cover")).toBeNull();
    await act(() => jest.advanceTimersByTime(1000));
    expect(clock.activeNow() - start).toBe(1000);
    expect(screen.getByTestId("game-clock")).toHaveTextContent("0:59");
  },
);
