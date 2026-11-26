import * as AppleAuthentication from "expo-apple-authentication";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { track } from "../analytics";
import {
  clearPendingLink,
  errorCode,
  resetPassword,
  type SignInOutcome,
  signInWithApple,
  signInWithEmail,
  signInWithFacebook,
  signInWithGoogle,
  signUpWithEmail,
} from "../auth";
import { APP_NAME } from "../config";
import { Button, DARK, Input, Logo, radius, Screen, space, typography, useColors } from "../ui";

const MESSAGES: Record<string, string> = {
  "auth/email-already-in-use": "That email already has an account. Sign in instead.",
  "auth/invalid-credential": "Wrong email or password.",
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/network-request-failed": "No connection. Try again.",
  "auth/too-many-requests": "Too many attempts. Try again later.",
  "auth/user-not-found": "Wrong email or password.",
  "auth/weak-password": "Use a password of at least 6 characters.",
  "auth/wrong-password": "Wrong email or password.",
};

const CONFLICT =
  "That email already has an account with another sign-in method. Sign in with it to link the two.";

/** req 25: Apple, Google, Facebook, and email+password, with provider-conflict linking. */
export default function SignInScreen() {
  const colors = useColors();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Leaving the screen abandons a pending link.
  useEffect(() => clearPendingLink, []);

  const run = async (provider: string, attempt: () => Promise<SignInOutcome>) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const outcome = await attempt();
      // The root layout sends a first sign-in on to the username picker (req 26).
      if (outcome === "ok") {
        track("sign_in", { provider });
        if (router.canGoBack()) router.back();
        else router.replace("/");
      } else if (outcome === "conflict") setMessage(CONFLICT);
    } catch (e) {
      setMessage(MESSAGES[errorCode(e) ?? ""] ?? "Sign-in failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!email.trim()) return setMessage("Enter your email first.");
    try {
      await resetPassword(email);
      setMessage("Check your email for a reset link.");
    } catch (e) {
      setMessage(MESSAGES[errorCode(e) ?? ""] ?? "Couldn't send the reset email.");
    }
  };

  return (
    <Screen contentContainerStyle={styles.screen}>
      <Stack.Screen options={{ title: "" }} />
      <View style={styles.intro}>
        <View style={styles.logo}>
          <Logo size={64} />
        </View>
        <Text style={[typography.largeTitle, styles.center, { color: colors.label }]}>
          {APP_NAME}
        </Text>
        <Text style={[typography.body, styles.center, { color: colors.secondaryLabel }]}>
          Sign in to play with friends
        </Text>
      </View>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
        buttonStyle={
          colors === DARK
            ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
            : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
        }
        cornerRadius={radius.cell}
        style={styles.apple}
        onPress={() => run("apple", signInWithApple)}
      />
      <Button
        testID="sign-in-google"
        title="Sign in with Google"
        variant="secondary"
        disabled={busy}
        onPress={() => run("google", signInWithGoogle)}
      />
      <Button
        testID="sign-in-facebook"
        title="Sign in with Facebook"
        variant="secondary"
        disabled={busy}
        onPress={() => run("facebook", signInWithFacebook)}
      />
      <View style={styles.divider}>
        <View style={[styles.hairline, { backgroundColor: colors.separator }]} />
        <Text style={[typography.footnote, { color: colors.secondaryLabel }]}>or</Text>
        <View style={[styles.hairline, { backgroundColor: colors.separator }]} />
      </View>
      {message && (
        <Text
          testID="sign-in-message"
          style={[typography.footnote, styles.center, { color: colors.secondaryLabel }]}
        >
          {message}
        </Text>
      )}
      <Input
        testID="email"
        accessibilityLabel="Email"
        placeholder="Email"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <Input
        testID="password"
        accessibilityLabel="Password"
        placeholder="Password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      <Button
        testID="email-sign-in"
        title="Sign in"
        disabled={busy}
        onPress={() => run("email", () => signInWithEmail(email, password))}
      />
      <Button
        testID="email-sign-up"
        title="Create account"
        variant="secondary"
        disabled={busy}
        onPress={() => run("email", () => signUpWithEmail(email, password))}
      />
      <Button testID="forgot-password" title="Forgot password?" variant="plain" onPress={reset} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  apple: { height: 52 },
  center: { textAlign: "center" },
  divider: { flexDirection: "row", alignItems: "center", gap: space.md, marginVertical: space.sm },
  hairline: { flex: 1, height: StyleSheet.hairlineWidth },
  intro: { gap: space.sm, marginBottom: space.lg },
  logo: { alignItems: "center", marginBottom: space.sm },
  screen: {
    flexGrow: 1,
    justifyContent: "center",
    alignSelf: "center",
    width: "100%",
    maxWidth: 420,
    gap: space.md,
    padding: space.lg,
  },
});
