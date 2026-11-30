import { fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { StyleSheet, Switch, useColorScheme } from "react-native";
import { Button, DARK, LIGHT, ListRow, ListSection, useColors } from "../ui";

jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: jest.fn(),
}));

beforeEach(() => {
  jest.mocked(useColorScheme).mockReturnValue("light");
});

test("Button fires onPress and ignores presses when disabled", async () => {
  const onPress = jest.fn();
  await render(<Button title="Continue" icon="arrow.right" onPress={onPress} testID="continue" />);

  expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  await fireEvent.press(screen.getByTestId("continue"));
  expect(onPress).toHaveBeenCalledTimes(1);

  await screen.rerender(<Button title="Continue" onPress={onPress} disabled testID="continue" />);
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  expect(screen.getByTestId("continue")).toHaveStyle({ opacity: 0.35 });
  await fireEvent.press(screen.getByTestId("continue"));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test("ListRow renders its title and value, forwards props, and fires onPress", async () => {
  const onPress = jest.fn();
  await render(
    <ListSection header="Preferences" footer="Changes are saved automatically.">
      <ListRow
        title="Appearance"
        subtitle="Choose your theme"
        value="System"
        icon="paintpalette"
        chevron
        onPress={onPress}
        accessibilityLabel="Choose appearance"
        testID="appearance"
      />
      <ListRow title="Sounds" accessory={<Switch accessibilityLabel="Sounds" value />} />
    </ListSection>,
  );

  expect(screen.getByText("Preferences")).toBeTruthy();
  expect(screen.getByText("Appearance")).toBeTruthy();
  expect(screen.getByText("Choose your theme")).toBeTruthy();
  expect(screen.getByText("System")).toBeTruthy();
  expect(screen.getByText("Changes are saved automatically.")).toBeTruthy();
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(screen.getByRole("switch", { name: "Sounds" })).toBeChecked();
  await fireEvent.press(screen.getByRole("button", { name: "Choose appearance" }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test("ListSection wraps its header accessory without growing the title and keeps plain headers unwrapped", async () => {
  await render(
    <ListSection
      header="Each kind of set"
      headerAccessory={
        <Button title="Show numbers" size="small" testID="numbers" onPress={jest.fn()} />
      }
    >
      <ListRow title="Only fill differs" testID="kind" />
    </ListSection>,
  );
  const header = screen.getByText("Each kind of set");
  expect(header.parent).toHaveStyle({
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    marginHorizontal: 2,
  });
  expect(screen.getByTestId("numbers").parent).toBe(header.parent);
  expect(header).toHaveStyle({ flexShrink: 1, marginStart: 14 });
  expect(StyleSheet.flatten(header.props.style).flexGrow).toBeUndefined();
  expect(StyleSheet.flatten(header.props.style).flex).toBeUndefined();

  await screen.rerender(
    <ListSection header="Each kind of set">
      <ListRow title="Only fill differs" testID="kind" />
    </ListSection>,
  );
  const plainHeader = screen.getByText("Each kind of set");
  expect(plainHeader).toHaveStyle({ marginHorizontal: 16 });
  expect(plainHeader.parent).toBe(screen.getByTestId("kind").parent!.parent);
});

test.each([
  ["dark", DARK],
  ["light", LIGHT],
  [null, LIGHT],
] as const)("useColors selects the palette for %s appearance", async (scheme, palette) => {
  jest.mocked(useColorScheme).mockReturnValue(scheme);
  const { result } = await renderHook(useColors);
  expect(result.current).toBe(palette);
});
