import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
  usePathname,
  useRouter,
  type ErrorBoundaryProps,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";

import { AnimatedSplashOverlay } from "@/components/animated-icon";
import { AppAlertHost } from "@/components/app-alert";
import AppTabs from "@/components/app-tabs";
import { SystemBars } from "@/components/system-bars";
import { AppStoreProvider, useAppStore } from "@/state/app-store";
import DemoStatusBanner from "@/components/demo-status-banner";
import AuthEntryScreen from "@/components/auth-entry-screen";
import { getDataMode } from "@/data/supabase-client";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { configureReminderDisplay, onReminderOpened } from "@/notifications/phone-reminders";
import { installCrashHandlers, reportCrash } from "@/monitoring/crash-reports";
import { LegalDocument } from "@/components/legal-document";

SplashScreen.preventAutoHideAsync();
configureReminderDisplay();
installCrashHandlers();

/** Shown instead of the app when a screen crashes, so people can recover. The crash is reported. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    void reportCrash(error, { screen: "app", fatal: false });
  }, [error]);
  return (
    <View style={styles.state}>
      <Text accessibilityRole="alert" style={styles.stateTitle}>
        Something went wrong.
      </Text>
      <Text style={styles.stateMessage}>
        Sorry about that. Try again, and if it keeps happening, close and reopen the app.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Try again"
        onPress={() => void retry()}
        style={styles.retry}
      >
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default function TabLayout() {
  const colorScheme = useColorScheme();
  return (
    <AppStoreProvider>
      <ThemedApp colorScheme={colorScheme} />
    </AppStoreProvider>
  );
}

function ThemedApp({ colorScheme }: { colorScheme: ReturnType<typeof useColorScheme> }) {
  const { preferences, authBootstrapState, authError, retryAuthBootstrap } = useAppStore();
  const customerTheme = useCustomerTheme();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  // A tapped reminder opens the bookings list.
  useEffect(() => onReminderOpened((url) => router.push(url as "/bookings")), [router]);
  const app = (
    <ThemeProvider
      value={preferences.darkMode || colorScheme === "dark" ? DarkTheme : DefaultTheme}
    >
      <View style={{ flex: 1, backgroundColor: customerTheme.background }}>
        <SystemBars dark={preferences.darkMode} />
        <DemoStatusBanner />
        <AnimatedSplashOverlay />
        <AppTabs />
        <AppAlertHost />
      </View>
    </ThemeProvider>
  );
  if (getDataMode() === "local") return app;
  if (authBootstrapState === "loading")
    return (
      <ThemeProvider value={DefaultTheme}>
        <SystemBars dark={false} />
        <View style={styles.state}>
          <ActivityIndicator accessibilityLabel="Loading account" size="large" color="#8A6A3A" />
          <Text style={styles.stateTitle}>Loading your account</Text>
        </View>
      </ThemeProvider>
    );
  if (authBootstrapState === "error")
    return (
      <ThemeProvider value={DefaultTheme}>
        <SystemBars dark={false} />
        <View style={styles.state}>
          <Text accessibilityRole="alert" style={styles.stateTitle}>
            We could not connect your account.
          </Text>
          <Text style={styles.stateMessage}>{authError || "Please try again."}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry account connection"
            onPress={() => {
              void retryAuthBootstrap().catch(() => undefined);
            }}
            style={styles.retry}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      </ThemeProvider>
    );
  // The store listings link to these, so they open without signing in.
  if (
    authBootstrapState === "unauthenticated" &&
    (pathname === "/privacy" || pathname === "/terms")
  )
    return (
      <ThemeProvider value={DefaultTheme}>
        <SystemBars dark={false} />
        <LegalDocument
          name={pathname === "/privacy" ? "privacy" : "terms"}
          onBack={() => router.replace("/")}
        />
      </ThemeProvider>
    );
  if (authBootstrapState === "unauthenticated")
    return (
      <ThemeProvider value={DefaultTheme}>
        <SystemBars dark={false} />
        <AuthEntryScreen />
      </ThemeProvider>
    );
  return app;
}

const styles = StyleSheet.create({
  state: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#F5F0EA",
  },
  stateTitle: { color: "#171717", fontSize: 22, fontWeight: "800", textAlign: "center" },
  stateMessage: {
    color: "#736C62",
    lineHeight: 22,
    marginTop: 8,
    maxWidth: 360,
    textAlign: "center",
  },
  retry: {
    minHeight: 48,
    minWidth: 140,
    marginTop: 20,
    borderRadius: 12,
    backgroundColor: "#171717",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  retryText: { color: "#FFF", fontWeight: "800" },
});
