import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "@/components/app-alert";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppStore } from "@/state/app-store";
import { useBookingTimeZone } from "@/hooks/use-booking-time-zone";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { formatBookingDate } from "@/domain/date";
import { getErrorMessage } from "@/domain/error";
import { getDataMode } from "@/data/supabase-client";
import type { Message } from "@/domain/models";

export default function ConversationScreen() {
  const { id, conversationId, bookingId } = useLocalSearchParams<{
    id?: string;
    conversationId?: string;
    bookingId?: string;
  }>();
  const router = useRouter();
  const {
    messages,
    bookings,
    messageLoading,
    messageError,
    sendMessage,
    markMessagesRead,
    loadConversation,
  } = useAppStore();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const bookingTimeZone = useBookingTimeZone();
  const [draft, setDraft] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState(false);
  const sendAttemptKey = useRef<string | null>(null);
  const inConversation = messages.filter((message) => message.conversationId === conversationId);
  const thread = inConversation.filter((message) => !message.placeholder);
  const participant = inConversation[0]?.participantName || "Studio";
  const booking = bookings.find(
    (item) => item.id === bookingId || item.id === inConversation[0]?.bookingId,
  );

  useEffect(() => {
    if (!conversationId) return;
    let active = true;
    loadConversation(conversationId)
      .catch(() => {
        if (active) setHistoryError(true);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
        void markMessagesRead(conversationId).catch(() => undefined);
      });
    return () => {
      active = false;
    };
  }, [conversationId, loadConversation, markMessagesRead]);

  const live = getDataMode() === "supabase";

  function openReport(message?: Message) {
    if (!live || !id) {
      showAlert("Report or block", "Reporting and blocking work in the live app.");
      return;
    }
    router.push({
      pathname: "/report",
      params: {
        userId: id,
        name: participant,
        ...(message ? { messageId: message.id } : {}),
      },
    });
  }

  async function submit() {
    const body = draft.trim();
    if (!body || !id || !conversationId || sending || messageError) return;
    setSendError(null);
    setSending(true);
    try {
      sendAttemptKey.current ??= `message-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      await sendMessage(
        {
          conversationId,
          participantId: id,
          participantName: participant,
          bookingId: booking?.id,
          body,
        },
        sendAttemptKey.current,
      );
      setDraft("");
      sendAttemptKey.current = null;
    } catch (error) {
      setSendError(getErrorMessage(error, "Message could not be sent. Please try again."));
    } finally {
      setSending(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to messages"
            onPress={() => router.back()}
            style={styles.headerButton}
          >
            <Text style={[styles.back, { color: theme.accent }]}>Back</Text>
          </Pressable>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: theme.text, fontSize: 20 * theme.textScale }]}
          >
            {participant}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Report or block ${participant}`}
            onPress={() => openReport()}
            style={styles.headerButton}
          >
            <Text style={styles.report}>Report</Text>
          </Pressable>
        </View>
        {booking && (
          <View style={[styles.context, { backgroundColor: theme.surface }]}>
            <Text style={[styles.contextTitle, { color: theme.text }]}>{booking.serviceName}</Text>
            <Text style={[styles.contextText, { color: theme.secondaryText }]}>
              {booking.studioName} · {formatBookingDate(booking.startsAt, bookingTimeZone(booking))}
            </Text>
          </View>
        )}
        {(messageLoading || historyLoading) && thread.length === 0 && (
          <Text accessibilityRole="alert" style={[styles.state, { color: theme.secondaryText }]}>
            Loading conversation...
          </Text>
        )}
        {historyError && !messageError && (
          <Text accessibilityRole="alert" style={[styles.state, { color: theme.accent }]}>
            Older messages could not be loaded. Go back and open the conversation again.
          </Text>
        )}
        {messageError && (
          <Text accessibilityRole="alert" style={[styles.state, { color: theme.accent }]}>
            This conversation is unavailable or you are not authorized to access it.
          </Text>
        )}
        {!messageLoading && !historyLoading && !messageError && thread.length === 0 && (
          <Text style={[styles.state, { color: theme.secondaryText }]}>
            No messages yet. Start the conversation about this booking.
          </Text>
        )}
        <ScrollView
          accessibilityLabel={`Conversation with ${participant}`}
          contentContainerStyle={styles.thread}
        >
          {thread.map((message) => {
            const mine = message.fromMe === true;
            const time = new Date(message.sentAt).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            });
            return (
              <Pressable
                key={message.id}
                accessible
                accessibilityLabel={`${mine ? "You" : participant}: ${message.body}, sent at ${time}`}
                accessibilityHint={mine ? undefined : "Press and hold to report this message"}
                accessibilityActions={
                  mine ? undefined : [{ name: "report", label: "Report message" }]
                }
                onAccessibilityAction={(event) => {
                  if (event.nativeEvent.actionName === "report") openReport(message);
                }}
                onLongPress={mine ? undefined : () => openReport(message)}
                style={[
                  styles.message,
                  mine
                    ? [styles.mine, { backgroundColor: theme.inverseSurface }]
                    : { backgroundColor: theme.surface },
                ]}
              >
                <Text
                  style={[
                    styles.body,
                    {
                      color: mine ? theme.inverseText : theme.text,
                      fontSize: 14 * theme.textScale,
                    },
                  ]}
                >
                  {message.body}
                </Text>
                <Text
                  style={[
                    styles.time,
                    {
                      color: mine ? theme.inverseText : theme.secondaryText,
                      fontSize: 11 * theme.textScale,
                    },
                    mine && styles.mineTime,
                  ]}
                >
                  {time}
                </Text>
                {/* A mouse can't press and hold, so the web shows the option. */}
                {!mine && live && Platform.OS === "web" && (
                  <Text
                    accessibilityRole="button"
                    onPress={() => openReport(message)}
                    style={[styles.reportMessage, { fontSize: 11 * theme.textScale }]}
                  >
                    Report
                  </Text>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
        {sendError && (
          <Text accessibilityRole="alert" style={[styles.error, { color: theme.accent }]}>
            Message could not be sent: {sendError}
          </Text>
        )}
        <View style={styles.composer}>
          <TextInput
            accessibilityLabel="Message"
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => void submit()}
            returnKeyType="send"
            submitBehavior="submit"
            // The web version still reads the older setting; keep the box focused after sending.
            blurOnSubmit={false}
            editable={!sending && !messageError}
            placeholder={sending ? "Sending..." : "Write a message"}
            placeholderTextColor={theme.secondaryText}
            style={[
              styles.input,
              { backgroundColor: theme.surface, color: theme.text, fontSize: 14 * theme.textScale },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send message"
            disabled={!draft.trim() || sending || Boolean(messageError)}
            onPress={() => void submit()}
            style={[
              styles.send,
              (!draft.trim() || sending || Boolean(messageError)) && styles.disabled,
            ]}
          >
            <Text style={styles.sendText}>{sending ? "Sending..." : "Send"}</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { flex: 1, padding: 18 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 48,
    },
    headerButton: { minWidth: 44, minHeight: 44, justifyContent: "center" },
    title: { color: theme.text, fontSize: 20 * theme.textScale, fontWeight: "800" },
    back: { color: theme.accent, fontWeight: "800", fontSize: 14 * theme.textScale },
    report: {
      color: theme.statusColors.negative,
      fontWeight: "800",
      fontSize: 14 * theme.textScale,
    },
    context: { borderRadius: 12, padding: 12, marginTop: 8 },
    contextTitle: { fontWeight: "800" },
    contextText: { marginTop: 4 },
    state: { marginTop: 12 },
    thread: { paddingVertical: 18, gap: 10 },
    message: { alignSelf: "flex-start", borderRadius: 14, padding: 12, maxWidth: "86%" },
    mine: { alignSelf: "flex-end" },
    mineTime: { opacity: 0.75, textAlign: "right" },
    reportMessage: { color: theme.statusColors.negative, fontWeight: "800", marginTop: 4 },
    body: { color: theme.text, fontSize: 14 * theme.textScale },
    time: { color: theme.secondaryText, fontSize: 11 * theme.textScale, marginTop: 5 },
    error: { marginBottom: 8 },
    composer: { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 8 },
    input: { flex: 1, minHeight: 46, borderRadius: 12, paddingHorizontal: 12 },
    send: {
      minHeight: 46,
      justifyContent: "center",
      paddingHorizontal: 14,
      borderRadius: 12,
      backgroundColor: theme.inverseSurface,
    },
    sendText: { color: theme.inverseText, fontWeight: "800", fontSize: 14 * theme.textScale },
    disabled: { opacity: 0.45 },
  });
}
