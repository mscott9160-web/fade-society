import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Stars } from "@/components/stars";
import { createSupabaseRepositories } from "@/data/repository-factory";
import type { BarberReview } from "@/data/supabase-review-repository";
import { REPORT_REASONS, type ReportReason } from "@/data/supabase-safety-repository";
import { getDataMode } from "@/data/supabase-client";
import { getErrorMessage } from "@/domain/error";
import { useCustomerTheme } from "@/hooks/use-customer-theme";

export { ratingSummary } from "@/domain/rating";

type Theme = ReturnType<typeof useCustomerTheme>;

function reviewDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

/**
 * A barber's reviews, newest first. With manage, the barber sees Reply and Report on each one.
 * Live app only.
 */
export function BarberReviews({
  barberId,
  barberName,
  manage = false,
}: {
  barberId: string;
  barberName: string;
  manage?: boolean;
}) {
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const [reviews, setReviews] = useState<BarberReview[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = getDataMode() === "supabase";

  useEffect(() => {
    if (!live) return;
    let active = true;
    createSupabaseRepositories()
      .review.listBarberReviews(barberId, manage ? 100 : 10)
      .then((list) => {
        if (active) setReviews(list);
      })
      .catch((cause: unknown) => {
        if (active) setError(getErrorMessage(cause, "Reviews could not be loaded."));
      });
    return () => {
      active = false;
    };
  }, [barberId, live, manage]);

  if (!live) return null;
  const update = (next: BarberReview) =>
    setReviews((current) => current?.map((item) => (item.id === next.id ? next : item)) ?? null);

  return (
    <View style={styles.section}>
      {!manage && <Text style={styles.heading}>Reviews</Text>}
      {error && <Text style={styles.muted}>{error}</Text>}
      {reviews === null && !error && <Text style={styles.muted}>Loading reviews...</Text>}
      {reviews?.length === 0 && (
        <Text style={styles.muted}>
          {manage
            ? "No reviews yet. Clients can review a visit once you mark it completed."
            : `${barberName} has no reviews yet.`}
        </Text>
      )}
      {reviews?.map((review) => (
        <ReviewCard
          key={review.id}
          review={review}
          barberName={barberName}
          manage={manage}
          onChange={update}
          styles={styles}
          theme={theme}
        />
      ))}
    </View>
  );
}

function ReviewCard({
  review,
  barberName,
  manage,
  onChange,
  styles,
  theme,
}: {
  review: BarberReview;
  barberName: string;
  manage: boolean;
  onChange: (review: BarberReview) => void;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  const [mode, setMode] = useState<"view" | "reply" | "report" | "reported">("view");
  const [draft, setDraft] = useState(review.reply ?? "");
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveReply() {
    setBusy(true);
    setError(null);
    try {
      await createSupabaseRepositories().review.replyToReview(review.id, draft);
      const reply = draft.trim() || undefined;
      onChange({ ...review, reply, repliedAt: reply ? new Date().toISOString() : undefined });
      setMode("view");
    } catch (cause) {
      setError(getErrorMessage(cause, "Your reply could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  async function sendReport() {
    if (!reason) {
      setError("Choose a reason first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createSupabaseRepositories().review.reportReview(review.id, reason);
      setMode("reported");
    } catch (cause) {
      setError(getErrorMessage(cause, "The report could not be sent."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <Stars rating={review.rating} />
        <Text style={styles.muted}>
          {review.reviewer} · {reviewDate(review.createdAt)}
        </Text>
      </View>
      {review.comment ? <Text style={styles.body}>{review.comment}</Text> : null}
      {review.reply && mode !== "reply" ? (
        <View style={styles.reply}>
          <Text style={styles.replyLabel}>Reply from {barberName}</Text>
          <Text style={styles.body}>{review.reply}</Text>
        </View>
      ) : null}

      {manage && mode === "view" && (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${review.reply ? "Edit reply to" : "Reply to"} ${review.reviewer}`}
            onPress={() => setMode("reply")}
            style={styles.action}
          >
            <Text style={styles.actionText}>{review.reply ? "Edit reply" : "Reply"}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Report review by ${review.reviewer}`}
            onPress={() => setMode("report")}
            style={styles.action}
          >
            <Text style={[styles.actionText, styles.negative]}>Report</Text>
          </Pressable>
        </View>
      )}

      {mode === "reply" && (
        <View style={styles.form}>
          <TextInput
            accessibilityLabel="Your reply"
            value={draft}
            onChangeText={setDraft}
            maxLength={500}
            multiline
            placeholder="Thank them, or answer their point. Everyone can see this."
            placeholderTextColor={theme.secondaryText}
            style={styles.input}
          />
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void saveReply()}
              style={styles.action}
            >
              <Text style={styles.actionText}>{busy ? "Saving..." : "Post reply"}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setDraft(review.reply ?? "");
                setMode("view");
              }}
              style={styles.action}
            >
              <Text style={styles.muted}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      )}

      {mode === "report" && (
        <View style={styles.form}>
          <Text style={styles.body}>
            Our team will look at this review. You can&apos;t remove reviews yourself.
          </Text>
          {REPORT_REASONS.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: reason === option.value }}
              onPress={() => {
                setReason(option.value);
                setError(null);
              }}
              style={[styles.reason, reason === option.value && styles.reasonSelected]}
            >
              <Text style={styles.body}>{option.label}</Text>
            </Pressable>
          ))}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void sendReport()}
              style={styles.action}
            >
              <Text style={[styles.actionText, styles.negative]}>
                {busy ? "Sending..." : "Send report"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMode("view")}
              style={styles.action}
            >
              <Text style={styles.muted}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      )}

      {mode === "reported" && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          Reported. Our team will review it.
        </Text>
      )}
      {error && (
        <Text accessibilityRole="alert" style={styles.negative}>
          {error}
        </Text>
      )}
    </View>
  );
}

function createStyles(theme: Theme) {
  const scaled = (size: number) => size * theme.textScale;
  return StyleSheet.create({
    section: { gap: 10, marginTop: 12 },
    heading: { color: theme.text, fontSize: scaled(18), fontWeight: "800" },
    muted: { color: theme.secondaryText, fontSize: scaled(13) },
    card: { backgroundColor: theme.surface, borderRadius: 14, gap: 6, padding: 14 },
    cardTop: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10 },
    body: { color: theme.text, fontSize: scaled(14), lineHeight: scaled(20) },
    reply: {
      borderLeftColor: theme.accent,
      borderLeftWidth: 3,
      gap: 2,
      marginTop: 4,
      paddingLeft: 10,
    },
    replyLabel: { color: theme.accent, fontSize: scaled(12), fontWeight: "800" },
    actions: { flexDirection: "row", gap: 16 },
    action: { minHeight: 44, justifyContent: "center" },
    actionText: { color: theme.accent, fontWeight: "800", fontSize: scaled(14) },
    negative: { color: theme.statusColors.negative, fontSize: scaled(14) },
    form: { gap: 8 },
    input: {
      minHeight: 80,
      borderRadius: 10,
      backgroundColor: theme.background,
      color: theme.text,
      fontSize: scaled(14),
      padding: 10,
      textAlignVertical: "top",
    },
    reason: {
      minHeight: 44,
      justifyContent: "center",
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: 12,
    },
    reasonSelected: { borderColor: theme.accent, borderWidth: 2 },
  });
}
