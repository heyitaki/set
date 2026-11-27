import { render, screen } from "@testing-library/react-native";
import Home from "../app/index";

// Home renders here without a navigator, so its backdrop's focus check has none to ask.
jest.mock("expo-router", () => ({
  ...jest.requireActual<object>("expo-router"),
  useIsFocused: () => true,
}));

test("home renders the app name", async () => {
  await render(<Home />);
  expect(screen.getByText("Set")).toBeTruthy();
});
