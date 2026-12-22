import React, { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { showAlert } from "@/components/app-alert";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatBookingDate, groupBookingTimes, makeDemoSlots } from "@/domain/date";
import { useAppStore } from "@/state/app-store";
import { isSlotTaken } from "@/state/app-store-core";
import type { Booking } from "@/domain/models";
import { getDataMode } from "@/data/supabase-client";
import { useBookingTimeZone } from "@/hooks/use-booking-time-zone";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { presentBookingStatus } from "@/domain/booking-status";
import { getErrorMessage } from "@/domain/error";
import { useRouter } from "expo-router";
import { Stars } from "@/components/stars";
import { useMyReviews } from "@/hooks/use-my-reviews";

export default function BookingsScreen() {
  const {
    bookings,
    hydrated,
    persistenceError,
    bookingLoading,
    bookingError,
    listOpenTimes,
    rescheduleBooking,
    cancelBooking,
    restoreBooking,
  } = useAppStore();
  const live = getDataMode() === "supabase";
  const router = useRouter();
  const myReviews = useMyReviews();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const bookingTimeZone = useBookingTimeZone();
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const active = bookings.filter(
    (booking) => presentBookingStatus(booking.status).category === "active",
  );
  const attention = bookings.filter(
    (booking) => presentBookingStatus(booking.status).category === "attention",
  );
  const history = bookings.filter(
    (booking) => presentBookingStatus(booking.status).category === "history",
  );

  useEffect(() => {
    if (!live || !selectedBooking) return;
    let activeRequest = true;
    const currentStart = new Date(selectedBooking.startsAt).toISOString();
    Promise.resolve().then(() => {
      if (!activeRequest) return;
      setAvailabilityLoading(true);
      setAvailabilityError(null);
      setAvailableSlots([]);
    });
    Promise.race([
      listOpenTimes(selectedBooking.barberId, selectedBooking.serviceId, selectedBooking.id),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("Availability took too long to load. Please try again.")),
          15000,
        ),
      ),
    ])
      .then((nextSlots) => {
        if (activeRequest) setAvailableSlots(nextSlots.filter((slot) => slot !== currentStart));
      })
      .catch((error: unknown) => {
        if (activeRequest)
          setAvailabilityError(
            getErrorMessage(error, "Availability could not be loaded. Please try again."),
          );
      })
      .finally(() => {
        if (activeRequest) setAvailabilityLoading(false);
      });
    return () => {
      activeRequest = false;
    };
  }, [listOpenTimes, live, selectedBooking]);

  function openReschedule(booking: Booking) {
    setFeedback(null);
    setActionError(null);
    setSelectedBooking(booking);
    setSelectedSlot("");
    if (!live)
      setAvailableSlots(
        makeDemoSlots().filter((slot) => !isSlotTaken(bookings, booking.barberId, slot)),
      );
  }

  function confirmCancellation(booking: Booking) {
    showAlert(
      "Cancel appointment?",
      "Free cancellation is available more than 24 hours before the appointment.",
      [
        { text: "Keep appointment", style: "cancel" },
        {
          text: "Cancel appointment",
          style: "destructive",
          onPress: () => {
            setSubmitting(true);
            setFeedback(null);
            setActionError(null);
            void cancelBooking(booking.id)
              .then(() => setFeedback("Your appointment was cancelled."))
              .catch((error: unknown) =>
                setActionError(
                  getErrorMessage(error, "Cancellation unavailable. Please try again."),
                ),
              )
              .finally(() => setSubmitting(false));
          },
        },
      ],
    );
  }

  function restore(booking: Booking) {
    setFeedback(null);
    setActionError(null);
    try {
      restoreBooking(booking.id);
      setFeedback("Your request was sent again. The studio needs to confirm it.");
    } catch (error) {
      setActionError(getErrorMessage(error, "This booking could not be restored."));
    }
  }

  async function saveReschedule() {
    if (!selectedBooking || !selectedSlot) return;
    setSubmitting(true);
    setFeedback(null);
    setActionError(null);
    try {
      await rescheduleBooking(selectedBooking.id, selectedSlot);
      setSelectedBooking(null);
      setFeedback("Your appointment was rescheduled.");
    } catch (error) {
      setActionError(getErrorMessage(error, "Rescheduling unavailable. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  if (!hydrated || bookingLoading)
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.empty}>
          <Text style={[styles.title, { color: theme.text, fontSize: 32 * theme.textScale }]}>
            Loading your bookings...
          </Text>
        </View>
      </SafeAreaView>
    );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: theme.text, fontSize: 32 * theme.textScale }]}>
          Bookings
        </Text>
        <Text
          style={[styles.subtitle, { color: theme.secondaryText, fontSize: 14 * theme.textScale }]}
        >
          Your appointments, all in one place.
        </Text>
        {persistenceError && (
          <Text accessibilityRole="alert" style={styles.warning}>
            {persistenceError}
          </Text>
        )}
        {bookingError && (
          <Text accessibilityRole="alert" style={styles.warning}>
            {bookingError}
          </Text>
        )}
        {feedback && (
          <Text accessibilityRole="alert" style={styles.warning}>
            {feedback}
          </Text>
        )}
        {actionError && (
          <Text accessibilityRole="alert" style={styles.warning}>
            {actionError}
          </Text>
        )}
        {active.length === 0 && attention.length === 0 && (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface }]}>
            <Text
              style={[styles.sectionTitle, { color: theme.text, fontSize: 18 * theme.textScale }]}
            >
              Nothing booked yet
            </Text>
            <Text style={[styles.subtitle, { color: theme.secondaryText }]}>
              Find a barber and choose a time that works for you.
            </Text>
          </View>
        )}
        {active.length > 0 && (
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Upcoming</Text>
        )}
        {active.map((booking) => (
          <BookingCard
            key={booking.id}
            booking={booking}
            theme={theme}
            submitting={submitting}
            onReschedule={() => openReschedule(booking)}
            onCancel={() => confirmCancellation(booking)}
          />
        ))}
        {attention.length > 0 && (
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Needs attention</Text>
        )}
        {attention.map((booking) => (
          <BookingCard
            key={booking.id}
            booking={booking}
            theme={theme}
            submitting={submitting}
            onReschedule={() => openReschedule(booking)}
            onCancel={() => {}}
          />
        ))}
        {history.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>History</Text>
            {history.map((booking) => {
              const status = presentBookingStatus(booking.status);
              return (
                <View
                  key={booking.id}
                  style={[
                    styles.card,
                    styles.mutedCard,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.service, { color: theme.text }]}>{booking.serviceName}</Text>
                  <Text style={[styles.meta, { color: theme.secondaryText }]}>
                    {formatBookingDate(booking.startsAt, bookingTimeZone(booking))} /{" "}
                    {booking.barberName}
                  </Text>
                  <Text
                    accessibilityRole="text"
                    style={[styles.status, { color: theme.statusColors[status.tone] }]}
                  >
                    {status.label}
                  </Text>
                  <Text style={[styles.meta, { color: theme.secondaryText }]}>
                    {status.explanation}
                  </Text>
                  {live && booking.status === "completed" && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        myReviews.has(booking.id)
                          ? `Change your review of ${booking.serviceName} with ${booking.barberName}`
                          : `Rate your visit with ${booking.barberName}`
                      }
                      onPress={() =>
                        router.push({ pathname: "/review", params: { bookingId: booking.id } })
                      }
                      style={[styles.secondaryButton, styles.reviewButton]}
                    >
                      {myReviews.has(booking.id) ? (
                        <View style={styles.reviewRow}>
                          <Stars rating={myReviews.get(booking.id)!.rating} />
                          <Text style={styles.secondaryText}>Change review</Text>
                        </View>
                      ) : (
                        <Text style={styles.secondaryText}>Rate your visit</Text>
                      )}
                    </Pressable>
                  )}
                  {!live && booking.status === "cancelled" && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Restore ${booking.serviceName}`}
                      onPress={() => restore(booking)}
                      style={styles.secondaryButton}
                    >
                      <Text style={styles.secondaryText}>Restore booking</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
      <Modal
        visible={Boolean(selectedBooking)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedBooking(null)}
      >
        <View style={styles.overlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Reschedule appointment</Text>
            <Text style={styles.subtitle}>
              Choose a new time for {selectedBooking?.serviceName}.
            </Text>
            {availabilityLoading && <Text style={styles.meta}>Loading available times...</Text>}
            {availabilityError && (
              <Text accessibilityRole="alert" style={styles.warning}>
                {availabilityError}
              </Text>
            )}
            {!availabilityLoading && !availabilityError && availableSlots.length === 0 && (
              <Text style={styles.meta}>No other times are available right now.</Text>
            )}
            {/* Weekly hours can offer many times, so they scroll by day while the buttons stay put. */}
            <ScrollView style={styles.modalList}>
              {groupBookingTimes(
                availableSlots,
                selectedBooking ? bookingTimeZone(selectedBooking) : undefined,
              ).map((group) => (
                <View key={group.date}>
                  <Text style={styles.dayLabel}>{group.label}</Text>
                  <View style={styles.grid}>
                    {group.times.map(({ value, label }) => (
                      <Pressable
                        key={value}
                        accessibilityRole="button"
                        accessibilityLabel={`Choose ${formatBookingDate(value, selectedBooking ? bookingTimeZone(selectedBooking) : undefined)}`}
                        accessibilityState={{ selected: selectedSlot === value }}
                        onPress={() => setSelectedSlot(value)}
                        style={[styles.slot, selectedSlot === value && styles.active]}
                      >
                        <Text
                          style={[styles.slotText, selectedSlot === value && styles.activeText]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}
            </ScrollView>
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close reschedule dialog"
                onPress={() => setSelectedBooking(null)}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryText}>Close</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Save new appointment time"
                accessibilityState={{
                  disabled: !selectedSlot || submitting || availabilityLoading,
                }}
                disabled={!selectedSlot || submitting || availabilityLoading}
                onPress={() => {
                  void saveReschedule();
                }}
                style={[
                  styles.confirm,
                  (!selectedSlot || submitting || availabilityLoading) && styles.disabled,
                ]}
              >
                <Text style={styles.confirmText}>{submitting ? "Saving..." : "Save time"}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function BookingCard({
  booking,
  theme,
  submitting,
  onReschedule,
  onCancel,
}: {
  booking: Booking;
  theme: ReturnType<typeof useCustomerTheme>;
  submitting: boolean;
  onReschedule: () => void;
  onCancel: () => void;
}) {
  const styles = createStyles(theme);
  const bookingTimeZone = useBookingTimeZone();
  const status = presentBookingStatus(booking.status);
  const canChange = booking.status === "pending" || booking.status === "confirmed";
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.cardTop}>
        <View>
          <Text style={[styles.service, { color: theme.text }]}>{booking.serviceName}</Text>
          <Text style={[styles.meta, { color: theme.secondaryText }]}>
            {booking.barberName} / {booking.studioName}
          </Text>
        </View>
        <Text
          accessibilityRole="text"
          style={[styles.status, { color: theme.statusColors[status.tone] }]}
        >
          {status.label}
        </Text>
      </View>
      <Text style={[styles.date, { color: theme.text }]}>
        {formatBookingDate(booking.startsAt, bookingTimeZone(booking))}
      </Text>
      <Text style={[styles.meta, { color: theme.secondaryText }]}>{status.explanation}</Text>
      <Text style={[styles.meta, { color: theme.secondaryText }]}>
        Reference {booking.confirmationCode}
      </Text>
      <Text style={{ color: theme.accent, fontSize: 12, marginTop: 10 }}>
        {booking.cancellationPolicy}
      </Text>
      {canChange && (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Reschedule ${booking.serviceName}`}
            disabled={submitting}
            onPress={onReschedule}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryText}>Reschedule</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Cancel ${booking.serviceName}`}
            disabled={submitting}
            onPress={onCancel}
            style={styles.cancelButton}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 18, paddingBottom: 48 },
    title: { color: theme.text, fontSize: 32 * theme.textScale, fontWeight: "800", marginTop: 12 },
    subtitle: {
      color: theme.secondaryText,
      marginTop: 6,
      marginBottom: 18,
      fontSize: 14 * theme.textScale,
    },
    warning: {
      color: "#8C4A1D",
      backgroundColor: "#FCE7D5",
      padding: 12,
      borderRadius: 10,
      marginBottom: 14,
      fontSize: 14 * theme.textScale,
    },
    card: {
      backgroundColor: theme.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 16,
      marginBottom: 14,
    },
    mutedCard: { opacity: 0.72 },
    reviewButton: { marginTop: 12, alignSelf: "flex-start", paddingHorizontal: 14 },
    reviewRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    cardTop: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
    service: { color: theme.text, fontSize: 18 * theme.textScale, fontWeight: "800" },
    meta: { color: theme.secondaryText, marginTop: 5, fontSize: 14 * theme.textScale },
    date: { color: theme.text, fontSize: 16 * theme.textScale, fontWeight: "800", marginTop: 16 },
    status: {
      color: "#1E7A4B",
      fontSize: 11 * theme.textScale,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    sectionTitle: {
      color: theme.text,
      fontSize: 18 * theme.textScale,
      fontWeight: "800",
      marginTop: 18,
      marginBottom: 10,
    },
    empty: { padding: 24 },
    emptyCard: { backgroundColor: theme.surface, borderRadius: 18, padding: 18, marginTop: 18 },
    actions: {
      flexDirection: "row",
      justifyContent: "flex-end",
      alignItems: "center",
      gap: 12,
      marginTop: 16,
    },
    secondaryButton: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 12,
      borderRadius: 10,
      backgroundColor: theme.background,
    },
    secondaryText: { color: theme.text, fontWeight: "800", fontSize: 14 * theme.textScale },
    cancelButton: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 12,
      borderRadius: 10,
      backgroundColor: "#FDECEA",
    },
    cancelText: { color: "#B93A2F", fontWeight: "800", fontSize: 14 * theme.textScale },
    overlay: { flex: 1, justifyContent: "center", padding: 18, backgroundColor: "rgba(0,0,0,.42)" },
    modal: {
      width: "100%",
      maxWidth: 560,
      alignSelf: "center",
      backgroundColor: theme.surface,
      borderRadius: 18,
      maxHeight: "90%",
      padding: 18,
    },
    modalList: { flexShrink: 1, marginTop: 6 },
    dayLabel: {
      color: theme.secondaryText,
      fontSize: 13 * theme.textScale,
      fontWeight: "800",
      marginTop: 12,
    },
    modalTitle: { color: theme.text, fontSize: 20 * theme.textScale, fontWeight: "800" },
    grid: { flexDirection: "row", flexWrap: "wrap", marginTop: 8 },
    slot: {
      minHeight: 44,
      padding: 11,
      borderRadius: 10,
      backgroundColor: theme.background,
      marginRight: 8,
      marginBottom: 8,
    },
    active: { backgroundColor: theme.inverseSurface },
    slotText: { color: theme.text, fontWeight: "700", fontSize: 14 * theme.textScale },
    activeText: { color: theme.inverseText },
    confirm: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 14,
      borderRadius: 10,
      backgroundColor: "#D9B778",
    },
    disabled: { opacity: 0.45 },
    confirmText: { color: "#171717", fontWeight: "800", fontSize: 14 * theme.textScale },
  });
}
