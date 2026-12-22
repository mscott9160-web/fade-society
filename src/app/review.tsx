import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { StarPicker } from "@/components/stars";
import { createSupabaseRepositories } from "@/data/repository-factory";
import { getDataMode } from "@/data/supabase-client";
import { formatBookingDate } from "@/domain/date";
import { getErrorMessage } from "@/domain/error";
import { useBookingTimeZone } from "@/hooks/use-booking-time-zone";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { useAppStore } from "@/state/app-store";

const COMMENT_LIMIT = 500;

/** Rate a completed visit, or change an earlier rating. */
export default function ReviewScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const router = useRouter();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const bookingTimeZone = useBookingTimeZone();
  const { bookings } = useAppStore();
  const booking = bookings.find((item) => item.id === bookingId);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!bookingId || getDataMode() !== "supabase") return;
    let active = true;
    createSupabaseRepositories()
      .review.listMyReviews()
      .then((reviews) => {
        const earlier = reviews.find((review) => review.bookingId === bookingId);
        if (!active || !earlier) return;
        setRating(earlier.rating);
        setComment(earlier.comment ?? "");
        setEditing(true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [bookingId]);

  async function save() {
    if (!bookingId) return;
    if (rating === 0) {
      setError("Choose 1 to 5 stars.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createSupabaseRepositories().review.submitReview(bookingId, rating, comment);
      setSaved(true);
    } catch (cause) {
      setError(getErrorMessage(cause, "Your review could not be saved. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  if (saved)
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Text accessibilityRole="header" style={styles.title}>
            Thanks for your review
          </Text>
          <Text style={styles.copy}>
            It helps {booking?.barberName ?? "your barber"} and other clients. You can change it any
            time from Bookings.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace("/bookings")}
            style={styles.primary}
          >
            <Text style={styles.primaryText}>Back to bookings</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" onPress={() => router.replace("/bookings")}>
          <Text style={styles.back}>Cancel</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          {editing ? "Change your review" : "Rate your visit"}
        </Text>
        {booking && (
          <Text style={styles.copy}>
            {booking.serviceName} with {booking.barberName},{" "}
            {formatBookingDate(booking.startsAt, bookingTimeZone(booking))}
          </Text>
        )}
        {getDataMode() !== "supabase" ? (
          <Text style={styles.copy}>Reviews work in the live app.</Text>
        ) : (
          <>
            <StarPicker
              value={rating}
              onChange={(value) => {
                setRating(value);
                setError(null);
              }}
            />
            <Text style={styles.label}>Tell others about your cut (optional)</Text>
            <TextInput
              accessibilityLabel="Comment"
              value={comment}
              onChangeText={setComment}
              maxLength={COMMENT_LIMIT}
              multiline
              placeholder="What stood out?"
              placeholderTextColor={theme.secondaryText}
              style={styles.input}
            />
            <Text style={styles.hint}>
              {comment.length}/{COMMENT_LIMIT}. Shown on the barber&apos;s profile with your first
              name and initial.
            </Text>
            {error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saving }}
              disabled={saving}
              onPress={() => void save()}
              style={[styles.primary, saving && styles.disabled]}
            >
              <Text style={styles.primaryText}>
                {saving ? "Saving..." : editing ? "Save changes" : "Post review"}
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
    container: { padding: 20, paddingBottom: 60, gap: 10, maxWidth: 640, width: "100%" },
    back: { color: theme.accent, fontWeight: "800", fontSize: scaled(14), paddingVertical: 12 },
    title: { color: theme.text, fontSize: scaled(24), fontWeight: "800" },
    copy: { color: theme.secondaryText, fontSize: scaled(14), lineHeight: scaled(20) },
    label: { color: theme.text, fontSize: scaled(15), fontWeight: "800", marginTop: 8 },
    input: {
      minHeight: 110,
      borderRadius: 12,
      backgroundColor: theme.surface,
      color: theme.text,
      fontSize: scaled(14),
      padding: 12,
      textAlignVertical: "top",
    },
    hint: { color: theme.secondaryText, fontSize: scaled(12) },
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
    disabled: { opacity: 0.5 },
  });
}
