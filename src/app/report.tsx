import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { getErrorMessage } from "@/domain/error";
import { getDataMode } from "@/data/supabase-client";
import { createSupabaseRepositories } from "@/data/repository-factory";
import { REPORT_REASONS, type ReportReason } from "@/data/supabase-safety-repository";
import { useAppStore } from "@/state/app-store";

/** Reports a message or a person, and can block them. Opened from a conversation. */
export default function ReportScreen() {
  const { userId, name, messageId } = useLocalSearchParams<{
    userId?: string;
    name?: string;
    messageId?: string;
  }>();
  const router = useRouter();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const { refreshMessages, messages } = useAppStore();
  // Looked up here rather than passed in the address, which web hosts write to their logs.
  const preview = messageId
    ? messages.find((message) => message.id === messageId)?.body.slice(0, 200)
    : undefined;
  const person = name || "this person";
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ reported: boolean; blocked: boolean } | null>(null);

  if (getDataMode() !== "supabase" || !userId)
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Text style={styles.title}>Reporting needs the live app</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={styles.secondary}
          >
            <Text style={styles.secondaryText}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );

  async function run(action: "report" | "block") {
    if (!userId) return;
    if (action === "report" && !reason) {
      setError("Choose a reason first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const safety = createSupabaseRepositories().safety;
      if (action === "report" && reason) {
        if (messageId) await safety.reportMessage(messageId, reason, details);
        else await safety.reportUser(userId, reason, details);
      }
      const blocked = action === "block" || alsoBlock;
      if (blocked) {
        await safety.blockUser(userId);
        void refreshMessages().catch(() => undefined);
      }
      setDone({ reported: action === "report", blocked });
    } catch (cause) {
      setError(getErrorMessage(cause, "That didn't go through. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Text accessibilityRole="header" style={styles.title}>
            {done.reported ? "Thanks for telling us" : `You blocked ${person}`}
          </Text>
          {done.reported && (
            <Text style={styles.copy}>
              We review every report and act on it, which can include removing the account.
            </Text>
          )}
          {done.blocked && (
            <Text style={styles.copy}>
              {person} can&apos;t message you, and the conversation is gone from your inbox. You can
              unblock them in Settings.
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace("/messages")}
            style={styles.primary}
          >
            <Text style={styles.primaryText}>Back to messages</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" onPress={() => router.back()}>
          <Text style={styles.back}>Cancel</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          {messageId ? "Report message" : `Report or block ${person}`}
        </Text>
        {preview ? (
          <View style={styles.quote}>
            <Text style={styles.quoteText} numberOfLines={4}>
              {preview}
            </Text>
          </View>
        ) : null}
        <Text style={styles.copy}>
          Only our team sees reports. {person} isn&apos;t told who reported them.
        </Text>

        <Text style={styles.sectionTitle}>What&apos;s wrong?</Text>
        <View accessibilityRole="radiogroup" style={styles.reasons}>
          {REPORT_REASONS.map((option) => {
            const selected = reason === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  setReason(option.value);
                  setError(null);
                }}
                style={[styles.reason, selected && styles.reasonSelected]}
              >
                <View style={[styles.dot, selected && styles.dotSelected]} />
                <Text style={styles.reasonText}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>Anything else we should know? (optional)</Text>
        <TextInput
          accessibilityLabel="Details"
          value={details}
          onChangeText={setDetails}
          maxLength={1000}
          multiline
          placeholder="What happened"
          placeholderTextColor={theme.secondaryText}
          style={styles.input}
        />

        <View style={styles.row}>
          <Text style={styles.rowText}>Also block {person}</Text>
          <Switch
            accessibilityLabel={`Also block ${person}`}
            value={alsoBlock}
            onValueChange={setAlsoBlock}
            trackColor={{ false: "#D8CEC2", true: theme.accent }}
            thumbColor={alsoBlock ? theme.text : "#FFFFFF"}
          />
        </View>

        {error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => void run("report")}
          style={[styles.primary, busy && styles.disabled]}
        >
          <Text style={styles.primaryText}>{busy ? "Sending..." : "Send report"}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => void run("block")}
          style={[styles.secondary, busy && styles.disabled]}
        >
          <Text style={styles.secondaryText}>Block {person} without reporting</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  const scaled = (size: number) => size * theme.textScale;
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 20, paddingBottom: 60, gap: 10, maxWidth: 640, width: "100%" },
    back: { color: theme.accent, fontWeight: "800", fontSize: scaled(14), paddingVertical: 12 },
    title: { color: theme.text, fontSize: scaled(24), fontWeight: "800" },
    copy: { color: theme.secondaryText, fontSize: scaled(14), lineHeight: scaled(20) },
    quote: {
      borderLeftColor: theme.border,
      borderLeftWidth: 3,
      paddingLeft: 12,
      paddingVertical: 4,
    },
    quoteText: { color: theme.text, fontSize: scaled(14), fontStyle: "italic" },
    sectionTitle: { color: theme.text, fontSize: scaled(15), fontWeight: "800", marginTop: 8 },
    reasons: { gap: 8 },
    reason: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
      paddingHorizontal: 14,
    },
    reasonSelected: { borderColor: theme.accent, borderWidth: 2 },
    dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: theme.border },
    dotSelected: { borderColor: theme.accent, backgroundColor: theme.accent },
    reasonText: { color: theme.text, fontSize: scaled(14), flex: 1 },
    input: {
      minHeight: 90,
      borderRadius: 12,
      backgroundColor: theme.surface,
      color: theme.text,
      fontSize: scaled(14),
      padding: 12,
      textAlignVertical: "top",
    },
    row: {
      minHeight: 56,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    rowText: { color: theme.text, fontSize: scaled(14), fontWeight: "800", flex: 1 },
    error: { color: theme.statusColors.negative, fontSize: scaled(14) },
    primary: {
      minHeight: 48,
      borderRadius: 12,
      backgroundColor: theme.inverseSurface,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 8,
    },
    primaryText: { color: theme.inverseText, fontWeight: "800", fontSize: scaled(14) },
    secondary: {
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.statusColors.negative,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 12,
    },
    secondaryText: {
      color: theme.statusColors.negative,
      fontWeight: "800",
      fontSize: scaled(14),
      textAlign: "center",
    },
    disabled: { opacity: 0.5 },
  });
}
