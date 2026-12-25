import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppStore } from "@/state/app-store";
import { getDataMode } from "@/data/supabase-client";
import { getLocalDateKey } from "@/domain/date";
import type { Booking } from "@/domain/models";
import { useBookingTimeZone } from "@/hooks/use-booking-time-zone";
import { BookingLinkCard } from "@/components/booking-link-card";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { BarberAvatar } from "@/components/barber-avatar";
import { BarberPhotoButtons } from "@/components/barber-photo-buttons";

export default function ProfileScreen() {
  const router = useRouter();
  const { bookings, currentUser, resetDemoData, role, barbers, studios } = useAppStore();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const bookingTimeZone = useBookingTimeZone();
  const localMode = getDataMode() === "local";
  const providerMode = role !== "customer";
  const confirmed = bookings.filter((booking) => booking.status !== "cancelled").length;
  const name = currentUser?.displayName || (localMode ? "Demo customer" : "Customer");
  const providerBarber = currentUser
    ? barbers.find((barber) => barber.id === currentUser.id)
    : undefined;
  const studioId = providerBarber?.studioId ?? bookings[0]?.studioId;
  const studio = studioId ? studios.find((item) => item.id === studioId) : undefined;
  const today = new Date();
  const isToday = (booking: Booking) => {
    const timeZone = bookingTimeZone(booking);
    return getLocalDateKey(booking.startsAt, timeZone) === getLocalDateKey(today, timeZone);
  };
  const pending = bookings.filter((booking) => booking.status === "pending").length;
  const todayCount = bookings.filter(
    (booking) => isToday(booking) && booking.status !== "cancelled",
  ).length;
  const upcoming = bookings.filter(
    (booking) =>
      new Date(booking.startsAt) > today && ["pending", "confirmed"].includes(booking.status),
  ).length;
  const completed = bookings.filter((booking) => booking.status === "completed").length;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: theme.text, fontSize: 32 * theme.textScale }]}>
          Profile
        </Text>
        <View style={[styles.profileCard, { backgroundColor: theme.inverseSurface }]}>
          <BarberAvatar
            name={name}
            photoUrl={providerBarber?.photoUrl}
            size={82}
            style={styles.avatar}
          />
          {providerBarber && !localMode && (
            <BarberPhotoButtons
              barberId={providerBarber.id}
              hasPhoto={Boolean(providerBarber.photoUrl)}
            />
          )}
          <Text style={styles.name}>{name}</Text>
          {providerMode ? (
            <>
              <Text style={styles.handle}>{role[0].toUpperCase() + role.slice(1)}</Text>
              {studio && <Text style={styles.handle}>{studio.name}</Text>}
            </>
          ) : (
            localMode && <Text style={styles.handle}>Local demo mode</Text>
          )}
          <Text style={styles.bio}>
            {providerMode
              ? "Your provider profile and studio workspace."
              : "Manage your account and upcoming appointments."}
          </Text>
        </View>
        {providerMode ? (
          <>
            <View style={styles.stats}>
              {[
                ["Pending", pending],
                ["Today", todayCount],
                ["Upcoming", upcoming],
                ["Completed", completed],
              ].map(([label, value]) => (
                <View
                  key={label as string}
                  style={[styles.stat, { backgroundColor: theme.surface }]}
                >
                  <Text
                    style={[styles.value, { color: theme.text, fontSize: 20 * theme.textScale }]}
                  >
                    {value}
                  </Text>
                  <Text style={[styles.label, { color: theme.secondaryText }]}>{label}</Text>
                </View>
              ))}
            </View>
            {providerBarber?.handle && <BookingLinkCard handle={providerBarber.handle} />}
            <View style={[styles.card, { backgroundColor: theme.surface }]}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Provider workspace</Text>
              <Text style={[styles.cardText, { color: theme.secondaryText }]}>
                {studio
                  ? `Appointments and availability for ${studio.name}.`
                  : "Appointments and availability for your provider account."}
              </Text>
            </View>
            <View style={styles.actions}>
              {[
                ["Today", "/today", "Review requests and appointments"],
                ["Messages", "/messages", "Open provider conversations"],
                ["Availability", "/availability", "Manage appointment slots"],
                ...(providerBarber && getDataMode() === "supabase"
                  ? [["Reviews", "/my-reviews", "Read and reply to client reviews"]]
                  : []),
                ["Settings", "/settings", "Change account preferences"],
              ].map(([label, path, hint]) => (
                <Pressable
                  key={path}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${label}`}
                  accessibilityHint={hint}
                  onPress={() => router.push(path as "/today")}
                  style={[
                    styles.action,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.actionText, { color: theme.text }]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : (
          <>
            <View style={styles.stats}>
              <View style={[styles.stat, { backgroundColor: theme.surface }]}>
                <Text style={[styles.value, { color: theme.text, fontSize: 20 * theme.textScale }]}>
                  {confirmed}
                </Text>
                <Text style={[styles.label, { color: theme.secondaryText }]}>Bookings</Text>
              </View>
            </View>
            <View style={[styles.card, { backgroundColor: theme.surface }]}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Booking summary</Text>
              <Text style={[styles.cardText, { color: theme.secondaryText }]}>
                {confirmed === 0
                  ? "No upcoming or past bookings yet."
                  : `${confirmed} booking${confirmed === 1 ? "" : "s"} on your account.`}
              </Text>
            </View>
            {!localMode && (
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Opens the barber application"
                onPress={() => router.push("/apply")}
                style={[styles.card, { backgroundColor: theme.surface }]}
              >
                <Text style={[styles.cardTitle, { color: theme.text }]}>Are you a barber?</Text>
                <Text style={[styles.cardText, { color: theme.secondaryText }]}>
                  Apply to list your chair. We check every barber before clients can find you.
                </Text>
                <Text style={[styles.cardText, { color: theme.accent, fontWeight: "800" }]}>
                  Apply
                </Text>
              </Pressable>
            )}
          </>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open settings"
          accessibilityHint="Change appearance and accessibility preferences"
          onPress={() => router.push("/settings")}
          style={styles.primary}
        >
          <Text style={styles.primaryText}>Settings</Text>
        </Pressable>
        {localMode && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset demo data"
            onPress={resetDemoData}
            style={styles.reset}
          >
            <Text style={styles.resetText}>Reset demo data</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 18, paddingBottom: 48 },
    title: { color: theme.text, fontSize: 32 * theme.textScale, fontWeight: "800", marginTop: 12 },
    profileCard: {
      backgroundColor: theme.inverseSurface,
      borderRadius: 22,
      padding: 22,
      alignItems: "center",
      marginTop: 18,
    },
    avatar: { marginBottom: 12 },
    name: { color: theme.inverseText, fontSize: 23 * theme.textScale, fontWeight: "800" },
    handle: { color: theme.inverseText, marginTop: 4, fontSize: 14 * theme.textScale },
    bio: {
      color: theme.inverseText,
      textAlign: "center",
      lineHeight: 20 * theme.textScale,
      marginTop: 10,
      fontSize: 14 * theme.textScale,
    },
    stats: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 16 },
    stat: {
      flex: 1,
      minWidth: "22%",
      backgroundColor: theme.surface,
      borderRadius: 14,
      padding: 14,
    },
    value: { color: theme.text, fontWeight: "800", fontSize: 20 * theme.textScale },
    label: { color: theme.secondaryText, marginTop: 4, fontSize: 12 * theme.textScale },
    card: { backgroundColor: theme.surface, borderRadius: 18, padding: 18, marginTop: 16 },
    cardTitle: {
      color: theme.text,
      fontSize: 17 * theme.textScale,
      fontWeight: "800",
      marginBottom: 10,
    },
    cardText: { color: theme.secondaryText, marginTop: 7, fontSize: 14 * theme.textScale },
    actions: { gap: 10, marginTop: 16 },
    action: {
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      justifyContent: "center",
      paddingHorizontal: 16,
    },
    actionText: { fontWeight: "800" },
    primary: {
      minHeight: 48,
      marginTop: 16,
      borderRadius: 12,
      backgroundColor: theme.inverseSurface,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryText: { color: theme.inverseText, fontWeight: "800", fontSize: 14 * theme.textScale },
    reset: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 10 },
    resetText: { color: theme.accent, fontWeight: "800", fontSize: 14 * theme.textScale },
  });
}
