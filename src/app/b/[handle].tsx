import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppStore } from "@/state/app-store";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { getErrorMessage } from "@/domain/error";

/**
 * A barber's personal booking link, /b/<handle>. Visitors who are signed out sign in first and
 * come back here; then it opens booking with that barber.
 */
export default function BookingLinkScreen() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const router = useRouter();
  const theme = useCustomerTheme();
  const { findBarberIdByHandle } = useAppStore();
  const [state, setState] = useState<"loading" | "missing" | { error: string }>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    findBarberIdByHandle(String(handle ?? ""))
      .then((barberId) => {
        if (!active) return;
        if (barberId) router.replace({ pathname: "/book", params: { barberId } });
        else setState("missing");
      })
      .catch((error: unknown) => {
        if (active) setState({ error: getErrorMessage(error, "Please try again.") });
      });
    return () => {
      active = false;
    };
  }, [attempt, findBarberIdByHandle, handle, router]);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.center}>
        {state === "loading" ? (
          <>
            <ActivityIndicator color={theme.accent} />
            <Text
              style={[
                styles.copy,
                {
                  color: theme.secondaryText,
                  fontSize: 15 * theme.textScale,
                  lineHeight: 21 * theme.textScale,
                },
              ]}
            >
              Opening booking...
            </Text>
          </>
        ) : (
          <>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: theme.text, fontSize: 24 * theme.textScale }]}
            >
              {state === "missing" ? "We couldn't find that barber" : "Booking didn't open"}
            </Text>
            <Text
              style={[
                styles.copy,
                {
                  color: theme.secondaryText,
                  fontSize: 15 * theme.textScale,
                  lineHeight: 21 * theme.textScale,
                },
              ]}
            >
              {state === "missing"
                ? "The link may be mistyped, or the barber may have changed it. Ask them for their current link, or look them up."
                : state.error}
            </Text>
            {state !== "missing" && (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setState("loading");
                  setAttempt((value) => value + 1);
                }}
                style={[styles.button, { backgroundColor: theme.inverseSurface }]}
              >
                <Text style={[styles.buttonText, { color: theme.inverseText }]}>Try again</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace("/find")}
              style={[styles.button, { borderColor: theme.border, borderWidth: 1 }]}
            >
              <Text style={[styles.buttonText, { color: theme.text }]}>Find a barber</Text>
            </Pressable>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
    maxWidth: 480,
    width: "100%",
    alignSelf: "center",
  },
  title: { fontWeight: "800", textAlign: "center" },
  copy: { textAlign: "center" },
  button: {
    alignItems: "center",
    alignSelf: "stretch",
    borderRadius: 10,
    justifyContent: "center",
    minHeight: 46,
  },
  buttonText: { fontWeight: "800" },
});
