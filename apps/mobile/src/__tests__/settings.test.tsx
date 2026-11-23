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
    colorblind: false,
    sounds: true,
    haptics: true,
  });
  await render(<SettingsScreen />);

  await fireEvent.press(screen.getByTestId("theme-bold"));
  await fireEvent(screen.getByTestId("toggle-colorblind"), "valueChange", true);
  await fireEvent(screen.getByTestId("toggle-sounds"), "valueChange", false);

  expect(screen.getByTestId("theme-bold")).toBeChecked();
  expect(screen.getByTestId("toggle-colorblind")).toBeChecked();
  // The theme previews switch to the colorblind palette with corner letters.
  expect(screen.getAllByTestId("card-mark").length).toBeGreaterThan(0);
  expect(JSON.parse(Storage.getItemSync("settings")!)).toEqual({
    theme: "bold",
    colorblind: true,
    sounds: false,
    haptics: true,
  });
});
