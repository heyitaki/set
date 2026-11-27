import { fireEvent, render, screen } from "@testing-library/react-native";
import Storage from "expo-sqlite/kv-store";
import SettingsScreen from "../app/settings";
import { getSettings } from "../settings";

jest.mock("expo-router", () => ({ Stack: { Screen: () => null } }));
jest.mock("expo-sqlite/kv-store", () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItemSync: (k: string) => store.get(k) ?? null,
      setItemSync: (k: string, v: string) => void store.set(k, v),
    },
  };
});

test("settings default on and persist changes made on the Settings screen", async () => {
  expect(getSettings()).toEqual({
    theme: "classic",
    sounds: true,
    haptics: true,
  });
  await render(<SettingsScreen />);

  await fireEvent.press(screen.getByTestId("theme-bold"));
  await fireEvent(screen.getByTestId("toggle-sounds"), "valueChange", false);

  expect(screen.getByTestId("theme-bold")).toBeChecked();
  expect(JSON.parse(Storage.getItemSync("settings")!)).toEqual({
    theme: "bold",
    sounds: false,
    haptics: true,
  });
});

test("settings ignore keys the app no longer has", () => {
  jest.isolateModules(() => {
    const storage = jest.requireMock<{ default: typeof Storage }>("expo-sqlite/kv-store").default;
    storage.setItemSync("settings", JSON.stringify({ theme: "bold", colorblind: true }));
    const { getSettings: load } = jest.requireActual<typeof import("../settings")>("../settings");
    expect(load()).toEqual({ theme: "bold", sounds: true, haptics: true });
  });
});
