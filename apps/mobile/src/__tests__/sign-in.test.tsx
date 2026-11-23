import * as fb from "@react-native-firebase/auth";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { startAccount } from "../account";
import SignInScreen from "../app/sign-in";
import UsernameScreen from "../app/username";

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  Stack: { Screen: () => null },
}));

const { mockAuthState } =
  fb as unknown as typeof import("../../__mocks__/@react-native-firebase/auth");

beforeEach(() => {
  jest.clearAllMocks();
  mockAuthState.setUser(null);
});

test("an email owned by another provider links the pending credential after signing in with it", async () => {
  jest
    .mocked(fb.signInWithCredential)
    .mockRejectedValueOnce(
      Object.assign(new Error("exists"), { code: "auth/account-exists-with-different-credential" }),
    );
  await render(<SignInScreen />);

  await fireEvent.press(screen.getByTestId("sign-in-google"));
  expect(screen.getByTestId("sign-in-message")).toHaveTextContent(/another sign-in method/);
  expect(fb.linkWithCredential).not.toHaveBeenCalled();
  expect(router.back).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByTestId("email"), "a@example.com");
  await fireEvent.changeText(screen.getByTestId("password"), "secret1");
  await fireEvent.press(screen.getByTestId("email-sign-in"));

  expect(fb.signInWithEmailAndPassword).toHaveBeenCalledWith(
    expect.anything(),
    "a@example.com",
    "secret1",
  );
  expect(fb.linkWithCredential).toHaveBeenCalledTimes(1);
  expect(fb.linkWithCredential).toHaveBeenCalledWith(
    { uid: "email-user" },
    { providerId: "google.com", token: "google-id-token", secret: undefined },
  );
  expect(router.back).toHaveBeenCalled();

  // The link is consumed: the next sign-in links nothing.
  await fireEvent.press(screen.getByTestId("email-sign-in"));
  expect(fb.linkWithCredential).toHaveBeenCalledTimes(1);
});

test("a sign-in without a conflict links nothing", async () => {
  await render(<SignInScreen />);
  await fireEvent.press(screen.getByTestId("sign-in-google"));
  expect(fb.signInWithCredential).toHaveBeenCalled();
  expect(fb.linkWithCredential).not.toHaveBeenCalled();
  expect(router.back).toHaveBeenCalled();
});

test("the username picker lowercases input and shows the server's refusal inline", async () => {
  global.fetch = jest.fn(async (url: string) =>
    url.endsWith("/me")
      ? Response.json({ uid: "u1", username: null, usernameChangedAt: null })
      : Response.json({ error: "username_taken" }, { status: 409 }),
  ) as unknown as typeof fetch;
  const stop = startAccount();
  mockAuthState.setUser("u1");
  await render(<UsernameScreen />);

  await fireEvent.changeText(screen.getByTestId("username-input"), "Ab");
  expect(screen.getByTestId("username-input").props.value).toBe("ab");
  await fireEvent.press(screen.getByTestId("username-save"));
  expect(screen.getByTestId("username-error")).toHaveTextContent(/^3-20 characters/);

  await fireEvent.changeText(screen.getByTestId("username-input"), "Alice_1");
  await fireEvent.press(screen.getByTestId("username-save"));
  expect(screen.getByTestId("username-error")).toHaveTextContent("That username is taken.");
  expect(global.fetch).toHaveBeenLastCalledWith(
    "http://localhost:8787/me/username",
    expect.objectContaining({ body: JSON.stringify({ username: "alice_1" }), method: "PUT" }),
  );
  stop();
});
