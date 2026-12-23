import React, { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { showAlert } from "@/components/app-alert";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppStore } from "@/state/app-store";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { getDataMode } from "@/data/supabase-client";
import { ReminderSettings } from "@/components/reminder-settings";

const screenReader = Platform.select({
  ios: {
    name: "VoiceOver",
    where: "your iPhone settings",
    steps: "Open Settings > Accessibility > VoiceOver to turn it on or off.",
  },
  android: {
    name: "TalkBack",
    where: "your Android settings",
    steps: "Open Settings > Accessibility > TalkBack to turn it on or off.",
  },
  default: {
    name: "Screen reader",
    where: "your device settings",
    steps: "Open your device's accessibility settings to turn it on or off.",
  },
});

export default function SettingsScreen() {
  const router = useRouter();
  const { preferences, updatePreferences, currentUser, role, signOut, barbers, studios } =
    useAppStore();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const scaled = (size: number) => size * theme.textScale;
  const [signingOut, setSigningOut] = useState(false);
  const providerStudio =
    currentUser &&
    studios.find(
      (studio) => studio.id === barbers.find((barber) => barber.id === currentUser.id)?.studioId,
    );

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to profile"
            onPress={() => router.back()}
            style={styles.back}
          >
            <Text style={[styles.backText, { color: theme.accent }]}>Back</Text>
          </Pressable>
          <Text style={[styles.title, { color: theme.text, fontSize: 22 * theme.textScale }]}>
            Settings
          </Text>
          <View style={styles.spacer} />
        </View>
        <Text style={[styles.subtitle, { color: theme.secondaryText, fontSize: scaled(14) }]}>
          Customize your Fade Society experience.
        </Text>
        <View style={[styles.section, { backgroundColor: theme.surface }]}>
          <Text
            style={[styles.sectionTitle, { color: theme.text, fontSize: 17 * theme.textScale }]}
          >
            Appearance
          </Text>
          <SettingRow
            label="Dark mode"
            description="Use a darker color theme throughout the app."
            value={preferences.darkMode}
            onValueChange={(value) => updatePreferences({ darkMode: value })}
            theme={theme}
          />
          <SettingRow
            label="Larger text"
            description="Increase text sizing for easier reading."
            value={preferences.largeText}
            onValueChange={(value) => updatePreferences({ largeText: value })}
            theme={theme}
          />
        </View>
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text, fontSize: scaled(17) }]}>
            Accessibility
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${screenReader.name} instructions`}
            onPress={() =>
              showAlert(
                `${screenReader.name} is controlled by ${screenReader.where}`,
                `${screenReader.steps} Fade Society provides labels and hints for supported controls.`,
              )
            }
            style={styles.infoRow}
          >
            <View style={styles.infoCopy}>
              <Text style={styles.rowTitle}>{screenReader.name}</Text>
              <Text style={styles.rowDescription}>Controlled by {screenReader.where}.</Text>
            </View>
            <Text style={styles.link}>Instructions</Text>
          </Pressable>
        </View>
        {role === "customer" && <ReminderSettings />}
        <View style={[styles.section, { backgroundColor: theme.surface }]}>
          <Text style={[styles.sectionTitle, { color: theme.text, fontSize: scaled(17) }]}>
            Account
          </Text>
          <Text style={[styles.accountEmail, { color: theme.secondaryText }]}>
            {currentUser?.displayName ?? (getDataMode() === "local" ? "Demo account" : "Account")}
          </Text>
          <Text style={[styles.accountRole, { color: theme.secondaryText }]}>Role: {role}</Text>
          {providerStudio && (
            <Text style={[styles.accountRole, { color: theme.secondaryText }]}>
              Studio: {providerStudio.name}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            accessibilityState={{ disabled: signingOut }}
            disabled={signingOut}
            onPress={() => void handleSignOut()}
            style={styles.signOut}
          >
            <Text style={styles.signOutText}>{signingOut ? "Signing out..." : "Sign out"}</Text>
          </Pressable>
          {getDataMode() === "supabase" && (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/blocked")}
              style={styles.deleteLink}
            >
              <Text style={[styles.link, { fontSize: scaled(14) }]}>Blocked people</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/privacy")}
            style={styles.deleteLink}
          >
            <Text style={[styles.link, { fontSize: scaled(14) }]}>Privacy policy</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/terms")}
            style={styles.deleteLink}
          >
            <Text style={[styles.link, { fontSize: scaled(14) }]}>Terms of service</Text>
          </Pressable>
          {getDataMode() === "supabase" && (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/delete-account")}
              style={styles.deleteLink}
            >
              <Text style={[styles.deleteLinkText, { fontSize: scaled(14) }]}>Delete account</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SettingRow({
  label,
  description,
  value,
  onValueChange,
  theme,
}: {
  label: string;
  description: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  theme: ReturnType<typeof useCustomerTheme>;
}) {
  const styles = createStyles(theme);
  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <View style={styles.infoCopy}>
        <Text style={[styles.rowTitle, { color: theme.text, fontSize: 14 * theme.textScale }]}>
          {label}
        </Text>
        <Text
          style={[
            styles.rowDescription,
            { color: theme.secondaryText, fontSize: 12 * theme.textScale },
          ]}
        >
          {description}
        </Text>
      </View>
      <Switch
        testID={`${label} switch`}
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked: value }}
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: "#D8CEC2", true: theme.accent }}
        thumbColor={value ? theme.text : "#FFFFFF"}
        style={styles.switch}
      />
    </View>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 18, paddingBottom: 48 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 48,
    },
    back: { minWidth: 64, minHeight: 44, justifyContent: "center" },
    backText: { color: theme.accent, fontWeight: "800", fontSize: 14 * theme.textScale },
    spacer: { minWidth: 64 },
    title: { color: theme.text, fontSize: 22 * theme.textScale, fontWeight: "800" },
    subtitle: { color: theme.secondaryText, marginBottom: 12, fontSize: 14 * theme.textScale },
    section: { backgroundColor: theme.surface, borderRadius: 18, padding: 16, marginTop: 14 },
    sectionTitle: {
      color: theme.text,
      fontSize: 17 * theme.textScale,
      fontWeight: "800",
      marginBottom: 8,
    },
    row: {
      minHeight: 64,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    // iOS pins switches to the top of the row by default.
    switch: { alignSelf: "center" },
    infoRow: {
      minHeight: 64,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    infoCopy: { flex: 1, paddingRight: 12 },
    rowTitle: { color: theme.text, fontWeight: "800", fontSize: 14 * theme.textScale },
    rowDescription: { color: theme.secondaryText, fontSize: 12 * theme.textScale, marginTop: 4 },
    link: { color: theme.accent, fontWeight: "800", fontSize: 14 * theme.textScale },
    accountEmail: { color: theme.secondaryText, marginBottom: 4, fontSize: 14 * theme.textScale },
    accountRole: { color: theme.secondaryText, marginBottom: 12, fontSize: 14 * theme.textScale },
    signOut: {
      minHeight: 46,
      borderRadius: 10,
      backgroundColor: theme.inverseSurface,
      alignItems: "center",
      justifyContent: "center",
    },
    signOutText: { color: theme.inverseText, fontWeight: "800", fontSize: 14 * theme.textScale },
    deleteLink: { alignItems: "center", justifyContent: "center", minHeight: 44, marginTop: 8 },
    deleteLinkText: { color: theme.statusColors.negative, fontWeight: "800" },
  });
}
