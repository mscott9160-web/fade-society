import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppStore } from "@/state/app-store";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { getErrorMessage } from "@/domain/error";
import { getDataMode } from "@/data/supabase-client";

const CONFIRM_WORD = "DELETE";

/**
 * Also the web address given to the app stores for account deletion: visitors who are
 * signed out see the sign-in form first, then this page.
 */
export default function DeleteAccountScreen() {
  const router = useRouter();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const { currentUser, deleteAccount } = useAppStore();
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmed = typed.trim().toUpperCase() === CONFIRM_WORD;
  const live = getDataMode() === "supabase";

  async function remove() {
    if (!confirmed) return;
    setDeleting(true);
    setError(null);
    try {
      // On success the sign-in screen replaces this one and says the account was deleted.
      await deleteAccount();
    } catch (cause: unknown) {
      setError(getErrorMessage(cause, "Your account could not be deleted. Please try again."));
      setDeleting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to settings"
          onPress={() => router.replace("/settings")}
        >
          <Text style={styles.back}>Back to settings</Text>
        </Pressable>
        <Text style={styles.title}>Delete your account</Text>
        {currentUser && <Text style={styles.copy}>Signed in as {currentUser.displayName}.</Text>}
        <Text style={styles.sectionTitle}>What happens</Text>
        <View style={styles.list}>
          <Text style={styles.item}>• Your profile and sign-in are deleted.</Text>
          <Text style={styles.item}>
            • Upcoming appointments you booked are cancelled, so others can take those times.
          </Text>
          <Text style={styles.item}>• Your conversations and messages are deleted.</Text>
          <Text style={styles.item}>
            • Past appointments stay in the shop&apos;s records without your name, shown as
            &quot;Deleted client&quot; or &quot;Former barber&quot;.
          </Text>
          <Text style={styles.item}>• This can&apos;t be undone.</Text>
        </View>
        <Text style={styles.copy}>
          Barbers need to cancel or finish their upcoming appointments first. The only owner of a
          shop needs to make someone else an owner first.
        </Text>
        {!live ? (
          <Text style={styles.copy}>The demo app has no account to delete.</Text>
        ) : (
          <>
            <Text style={styles.label} nativeID="confirm-label">
              Type {CONFIRM_WORD} to confirm
            </Text>
            <TextInput
              accessibilityLabel={`Type ${CONFIRM_WORD} to confirm`}
              accessibilityLabelledBy="confirm-label"
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!deleting}
              onChangeText={setTyped}
              placeholder={CONFIRM_WORD}
              placeholderTextColor={theme.secondaryText}
              style={styles.input}
              value={typed}
            />
            {error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !confirmed || deleting, busy: deleting }}
              disabled={!confirmed || deleting}
              onPress={() => {
                void remove();
              }}
              style={[styles.danger, (!confirmed || deleting) && styles.disabled]}
            >
              <Text style={styles.dangerText}>
                {deleting ? "Deleting..." : "Delete my account"}
              </Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  const scaled = (size: number) => size * theme.textScale;
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: {
      padding: 18,
      paddingBottom: 48,
      maxWidth: 560,
      width: "100%",
      alignSelf: "center",
    },
    back: { color: theme.accent, fontWeight: "800", marginBottom: 24 },
    title: { color: theme.text, fontSize: scaled(30), fontWeight: "800", marginBottom: 6 },
    sectionTitle: {
      color: theme.text,
      fontSize: scaled(18),
      fontWeight: "800",
      marginBottom: 8,
      marginTop: 20,
    },
    list: { gap: 6, marginBottom: 14 },
    item: { color: theme.text, fontSize: scaled(15), lineHeight: scaled(21) },
    copy: { color: theme.secondaryText, fontSize: scaled(14), lineHeight: scaled(20) },
    label: {
      color: theme.text,
      fontSize: scaled(14),
      fontWeight: "800",
      marginBottom: 6,
      marginTop: 22,
    },
    input: {
      borderColor: theme.border,
      borderRadius: 9,
      borderWidth: 1,
      color: theme.text,
      fontSize: scaled(16),
      minHeight: 46,
      paddingHorizontal: 12,
    },
    error: { color: theme.statusColors.negative, fontWeight: "700", marginTop: 10 },
    danger: {
      alignItems: "center",
      backgroundColor: "#B93A2F",
      borderRadius: 10,
      justifyContent: "center",
      marginTop: 16,
      minHeight: 48,
    },
    dangerText: { color: "#FFFFFF", fontWeight: "800" },
    disabled: { opacity: 0.45 },
  });
}
