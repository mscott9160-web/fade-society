import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAppStore } from "@/state/app-store";
import { getErrorMessage } from "@/domain/error";
import { LegalDocument } from "@/components/legal-document";

type Mode = "signIn" | "signUp" | "forgot" | "reset";

/** Matches minimum_password_length in supabase/config.toml and the online project. */
const MIN_PASSWORD = 10;

const COPY: Record<Mode, { title: string; subtitle: string; action: string }> = {
  signIn: {
    title: "Welcome back.",
    subtitle: "Sign in to manage your appointments and messages.",
    action: "Sign in",
  },
  signUp: {
    title: "Join the Society.",
    subtitle:
      "Create an account to book your next cut. Barbers: create one, then apply from Profile.",
    action: "Create account",
  },
  forgot: {
    title: "Reset your password.",
    subtitle: "Enter your email and we'll send you a 6-digit code.",
    action: "Email me a code",
  },
  reset: {
    title: "Enter your code.",
    subtitle: "",
    action: "Set new password",
  },
};

export default function AuthEntryScreen() {
  const { signIn, signUp, requestPasswordReset, resetPassword, authNotice } = useAppStore();
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<"privacy" | "terms" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const copy = COPY[mode];

  const switchTo = (next: Mode) => {
    setMode(next);
    setError(null);
    setMessage(null);
    if (next !== "reset") setCode("");
    if (next === "reset" || next === "forgot") setPassword("");
  };

  const sendCode = async () => {
    const address = email.trim();
    if (!address) throw new Error("Enter the email you signed up with.");
    await requestPasswordReset(address);
    switchTo("reset");
    // Same words whether or not the account exists, so the form can't be used to find accounts.
    setMessage(`If ${address} has an account, a code is on its way. It works for one hour.`);
  };

  const submit = async () => {
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      if (mode === "forgot") {
        await sendCode();
      } else if (mode === "reset") {
        if (!/^\d{6}$/.test(code.trim())) throw new Error("Enter the 6-digit code from the email.");
        if (password.length < MIN_PASSWORD)
          throw new Error(`Choose a password of at least ${MIN_PASSWORD} characters.`);
        // Success signs them in and the app opens; nothing else to show here.
        await resetPassword({ email: email.trim(), code: code.trim(), newPassword: password });
      } else {
        if (mode === "signUp") {
          const name = displayName.trim();
          if (name.length < 2 || name.length > 40)
            throw new Error(
              "Enter your name (2 to 40 characters). Barbers see it on your bookings.",
            );
          if (password.length < MIN_PASSWORD)
            throw new Error(`Choose a password of at least ${MIN_PASSWORD} characters.`);
        }
        const result =
          mode === "signIn"
            ? await signIn({ email: email.trim(), password })
            : await signUp({
                email: email.trim(),
                password,
                displayName: displayName.trim(),
              });
        if (result.requiresEmailConfirmation)
          setMessage("Account created. Check your email to confirm your account, then sign in.");
      }
    } catch (submitError: unknown) {
      setError(getErrorMessage(submitError, "Something went wrong. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  if (reading) return <LegalDocument name={reading} onBack={() => setReading(null)} />;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Text style={styles.eyebrow}>Fade Society</Text>
          <Text accessibilityRole="header" style={styles.title}>
            {copy.title}
          </Text>
          {copy.subtitle ? <Text style={styles.subtitle}>{copy.subtitle}</Text> : null}
          {mode === "reset" && <View style={styles.spacer} />}
          {authNotice && !error && !message && (
            <Text accessibilityLiveRegion="polite" style={styles.notice}>
              {authNotice}
            </Text>
          )}
          {mode === "signUp" && (
            <Field
              label="Name"
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Your name"
              autoComplete="name"
            />
          )}
          {mode !== "reset" && (
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              autoComplete="email"
              keyboardType="email-address"
              autoCapitalize="none"
            />
          )}
          {mode === "reset" && (
            <Field
              label="6-digit code"
              value={code}
              onChangeText={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
              placeholder="6 digits"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              keyboardType="number-pad"
              maxLength={6}
            />
          )}
          {mode !== "forgot" && (
            <Field
              label={mode === "reset" ? "New password" : "Password"}
              value={password}
              onChangeText={setPassword}
              placeholder={
                mode === "signIn" ? "Your password" : `At least ${MIN_PASSWORD} characters`
              }
              autoComplete={mode === "signIn" ? "current-password" : "new-password"}
              secureTextEntry
            />
          )}
          {mode === "signIn" && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Forgot password"
              onPress={() => switchTo("forgot")}
              style={styles.forgot}
            >
              <Text style={styles.switchText}>Forgot password?</Text>
            </Pressable>
          )}
          {error && (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          )}
          {message && (
            <Text accessibilityLiveRegion="polite" style={styles.message}>
              {message}
            </Text>
          )}
          {mode === "signUp" && (
            <Text style={styles.agree}>
              By creating an account you agree to the{" "}
              <Text
                accessibilityRole="link"
                onPress={() => setReading("terms")}
                style={styles.agreeLink}
              >
                Terms of Service
              </Text>{" "}
              and the{" "}
              <Text
                accessibilityRole="link"
                onPress={() => setReading("privacy")}
                style={styles.agreeLink}
              >
                Privacy Policy
              </Text>
              .
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.action}
            accessibilityState={{ disabled: submitting, busy: submitting }}
            disabled={submitting}
            onPress={() => void submit()}
            style={[styles.primary, submitting && styles.busy]}
          >
            {submitting ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.primaryText}>{copy.action}</Text>
            )}
          </Pressable>
          {mode === "reset" && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send a new code"
              disabled={submitting}
              onPress={() => {
                setError(null);
                setMessage(null);
                setSubmitting(true);
                sendCode()
                  .catch((sendError: unknown) =>
                    setError(getErrorMessage(sendError, "The code could not be sent.")),
                  )
                  .finally(() => setSubmitting(false));
              }}
              style={styles.switch}
            >
              <Text style={styles.switchText}>Send a new code</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              mode === "signIn" ? "Switch to create account" : "Switch to sign in"
            }
            onPress={() => switchTo(mode === "signIn" ? "signUp" : "signIn")}
            style={styles.switch}
          >
            <Text style={styles.switchText}>
              {mode === "signIn"
                ? "Need an account? Create one"
                : mode === "signUp"
                  ? "Already have an account? Sign in"
                  : "Back to sign in"}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, ...props }: { label: string } & React.ComponentProps<typeof TextInput>) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} style={styles.input} {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  agree: { color: "#736C62", fontSize: 13, lineHeight: 19, marginTop: 4, marginBottom: 4 },
  agreeLink: { color: "#8A6A3A", fontWeight: "800", textDecorationLine: "underline" },
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: "#F5F0EA" },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
    paddingBottom: 48,
    // Keeps the form a readable width on computers and tablets.
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
  notice: {
    color: "#171717",
    backgroundColor: "#F9DCA4",
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    lineHeight: 21,
  },
  eyebrow: { color: "#8A6A3A", fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" },
  title: { color: "#171717", fontSize: 34, fontWeight: "800", marginTop: 8 },
  subtitle: { color: "#736C62", fontSize: 16, lineHeight: 23, marginTop: 4, marginBottom: 24 },
  field: { marginBottom: 14 },
  label: { color: "#171717", fontWeight: "800", marginBottom: 6 },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: "#E9DED0",
    borderRadius: 12,
    backgroundColor: "#FFF",
    color: "#171717",
    paddingHorizontal: 14,
    fontSize: 16,
  },
  primary: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  primaryText: { color: "#FFF", fontWeight: "800" },
  switch: { minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 8 },
  forgot: { minHeight: 44, alignSelf: "flex-end", justifyContent: "center", marginTop: -6 },
  spacer: { height: 16 },
  busy: { opacity: 0.7 },
  switchText: { color: "#8A6A3A", fontWeight: "800" },
  error: { color: "#A33A2B", lineHeight: 20, marginBottom: 8 },
  message: { color: "#356B4A", lineHeight: 20, marginBottom: 8 },
});
