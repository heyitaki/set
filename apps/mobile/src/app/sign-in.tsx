import * as AppleAuthentication from "expo-apple-authentication";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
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
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: "Sign in" }} />
      {message && (
        <Text testID="sign-in-message" style={styles.message}>
          {message}
        </Text>
      )}
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={10}
        style={styles.apple}
        onPress={() => run("apple", signInWithApple)}
      />
      <Button
        testID="sign-in-google"
        label="Sign in with Google"
        onPress={() => run("google", signInWithGoogle)}
      />
      <Button
        testID="sign-in-facebook"
        label="Sign in with Facebook"
        onPress={() => run("facebook", signInWithFacebook)}
      />
      <Text style={styles.or}>or with email</Text>
      <TextInput
        testID="email"
        style={styles.input}
        placeholder="Email"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <TextInput
        testID="password"
        style={styles.input}
        placeholder="Password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      <View style={styles.row}>
        <Button
          testID="email-sign-in"
          label="Sign in"
          onPress={() => run("email", () => signInWithEmail(email, password))}
        />
        <Button
          testID="email-sign-up"
          label="Create account"
          onPress={() => run("email", () => signUpWithEmail(email, password))}
        />
      </View>
      <Pressable testID="forgot-password" accessibilityRole="button" onPress={reset}>
        <Text style={styles.link}>Forgot password?</Text>
      </Pressable>
    </ScrollView>
  );
}

type ButtonProps = { label: string; onPress: () => void; testID: string };

function Button({ label, onPress, testID }: ButtonProps) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={styles.button}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  apple: { height: 46 },
  button: {
    alignItems: "center",
    borderColor: "#3a5bd9",
    borderRadius: 10,
    borderWidth: 2,
    flexGrow: 1,
    padding: 12,
  },
  buttonText: { color: "#3a5bd9", fontSize: 16, fontWeight: "600" },
  input: { borderColor: "#d7dbe3", borderRadius: 10, borderWidth: 1, fontSize: 16, padding: 12 },
  link: { color: "#3a5bd9", fontSize: 15, textAlign: "center" },
  message: { fontSize: 15, textAlign: "center" },
  or: { color: "#6b7280", textAlign: "center" },
  row: { flexDirection: "row", gap: 12 },
  screen: { gap: 12, padding: 16 },
});
