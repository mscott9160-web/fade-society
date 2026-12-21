import React, { useCallback } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { showAlert } from "@/components/app-alert";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppStore } from "@/state/app-store";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { getDataMode } from "@/data/supabase-client";

export default function MessagesScreen() {
  const router = useRouter();
  const { messages, bookings, messageLoading, messageError, refreshMessages, role } = useAppStore();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const live = getDataMode() === "supabase";
  const threads = Array.from(
    new Map(messages.map((message) => [message.conversationId, message])).values(),
  );

  // Pick up conversations from bookings made since the list last loaded.
  useFocusEffect(
    useCallback(() => {
      if (live) void refreshMessages().catch(() => undefined);
    }, [live, refreshMessages]),
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: theme.text, fontSize: 32 * theme.textScale }]}>
          Messages
        </Text>
        <Text
          style={[styles.subtitle, { color: theme.secondaryText, fontSize: 14 * theme.textScale }]}
        >
          {role === "customer"
            ? "Stay connected to your barber and studio."
            : "Talk with your clients about their appointments."}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Contact Fade Society support"
          accessibilityHint="Opens support contact details"
          onPress={() =>
            showAlert(
              "Fade Society support",
              "For this demo, contact support at support@fadesociety.example.",
            )
          }
          style={[styles.supportCard, { backgroundColor: theme.inverseSurface }]}
        >
          <Text
            style={[
              styles.supportTitle,
              { color: theme.inverseText, fontSize: 15 * theme.textScale },
            ]}
          >
            Need help with a booking?
          </Text>
          <Text
            style={[
              styles.supportText,
              { color: theme.inverseAccent, fontSize: 14 * theme.textScale },
            ]}
          >
            Contact Fade Society support
          </Text>
        </Pressable>
        {live && messageLoading && threads.length === 0 && (
          <Text accessibilityRole="alert" style={[styles.subtitle, { color: theme.secondaryText }]}>
            Loading conversations...
          </Text>
        )}
        {live && messageError && (
          <View>
            <Text accessibilityRole="alert" style={[styles.subtitle, { color: theme.accent }]}>
              Unable to load conversations. You may not be authorized to view these bookings. Please
              try again.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retry loading conversations"
              onPress={() => {
                void refreshMessages().catch(() => undefined);
              }}
              style={styles.retry}
            >
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        )}
        {threads.map((message) => {
          const booking = bookings.find((item) => item.id === message.bookingId);
          return (
            <Pressable
              key={message.conversationId}
              accessibilityRole="button"
              accessibilityLabel={`Conversation with ${message.participantName}${booking ? ` about ${booking.serviceName}` : ""}${message.unread ? ", unread" : ""}`}
              accessibilityHint="Opens this conversation"
              onPress={() =>
                router.push({
                  pathname: "/messages/[id]",
                  params: {
                    id: message.participantId,
                    conversationId: message.conversationId,
                    bookingId: message.bookingId,
                  },
                })
              }
              style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <View style={styles.avatar} />
              <View style={styles.copy}>
                <View style={styles.top}>
                  <Text
                    style={[styles.name, { color: theme.text, fontSize: 14 * theme.textScale }]}
                  >
                    {message.participantName}
                  </Text>
                  {message.unread && (
                    <Text accessibilityRole="text" style={[styles.unread, { color: theme.accent }]}>
                      Unread
                    </Text>
                  )}
                </View>
                <Text
                  style={[styles.context, { color: theme.text, fontSize: 12 * theme.textScale }]}
                >
                  {booking
                    ? `${booking.serviceName} · ${booking.studioName}`
                    : "Booking conversation"}
                </Text>
                <Text
                  style={[
                    styles.preview,
                    { color: theme.secondaryText, fontSize: 14 * theme.textScale },
                  ]}
                >
                  {message.placeholder || !message.body
                    ? "No messages yet. Start the conversation."
                    : `${message.fromMe ? "You: " : ""}${message.body}`}
                </Text>
              </View>
            </Pressable>
          );
        })}
        {!messageLoading && threads.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No booking conversations</Text>
            <Text style={[styles.subtitle, { color: theme.secondaryText }]}>
              Conversations appear here when a booking is created.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 18 },
    title: { color: theme.text, fontSize: 32 * theme.textScale, fontWeight: "800", marginTop: 12 },
    subtitle: {
      color: theme.secondaryText,
      marginTop: 6,
      marginBottom: 18,
      fontSize: 14 * theme.textScale,
    },
    supportCard: {
      backgroundColor: theme.inverseSurface,
      borderRadius: 16,
      padding: 16,
      marginBottom: 16,
    },
    supportTitle: { color: theme.inverseText, fontWeight: "800", fontSize: 14 * theme.textScale },
    supportText: {
      color: theme.inverseAccent,
      marginTop: 5,
      fontWeight: "700",
      fontSize: 14 * theme.textScale,
    },
    retry: {
      alignSelf: "flex-start",
      backgroundColor: theme.inverseSurface,
      borderRadius: 10,
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 14,
      marginBottom: 14,
    },
    retryText: { color: theme.inverseText, fontWeight: "800", fontSize: 14 * theme.textScale },
    row: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: theme.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 14,
      marginBottom: 10,
      minHeight: 72,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: "#DAB67A",
      marginRight: 12,
    },
    copy: { flex: 1 },
    top: { flexDirection: "row", justifyContent: "space-between" },
    name: { color: theme.text, fontWeight: "800", fontSize: 14 * theme.textScale },
    context: { marginTop: 4, fontWeight: "700" },
    unread: { color: theme.accent, fontSize: 10 * theme.textScale, fontWeight: "800" },
    preview: { color: theme.secondaryText, marginTop: 5, fontSize: 14 * theme.textScale },
    empty: { backgroundColor: theme.surface, borderRadius: 16, padding: 18, marginTop: 12 },
    emptyTitle: { color: theme.text, fontSize: 18 * theme.textScale, fontWeight: "800" },
  });
}
