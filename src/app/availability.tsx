import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { showAlert } from "@/components/app-alert";
import { DateTimeField } from "@/components/date-time-field";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppStore } from "@/state/app-store";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import type { ProviderAvailabilitySlot } from "@/domain/models";
import { getLocalDateKey } from "@/domain/date";
import { getErrorMessage } from "@/domain/error";
import { fromWallClock, toWallClock } from "@/domain/time-zone";

const PROVIDER_ROLES = ["barber", "owner", "admin"];
const DAY_COUNT = 14;

function formatDate(value: Date) {
  return value.toLocaleDateString([], { dateStyle: "medium" });
}
function formatTime(value: Date) {
  return value.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
function getTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "local timezone";
}

export default function AvailabilityScreen() {
  const router = useRouter();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const {
    role,
    currentUser,
    barbers,
    studios,
    listProviderSlots,
    addProviderSlot,
    removeProviderSlot,
    reopenProviderSlot,
  } = useAppStore();
  const providerAccess = PROVIDER_ROLES.includes(role);
  const [selectedBarberId, setSelectedBarberId] = useState<string | undefined>(
    role === "barber" ? currentUser?.id : barbers[0]?.id,
  );
  const [date, setDate] = useState(new Date());
  const [startTime, setStartTime] = useState(new Date());
  const [endTime, setEndTime] = useState(() => new Date(Date.now() + 60 * 60 * 1000));
  const [slots, setSlots] = useState<ProviderAvailabilitySlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [changingId, setChangingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const activeBarberId = role === "barber" ? currentUser?.id : (selectedBarberId ?? barbers[0]?.id);
  const studio = studios.find(
    (item) => item.id === barbers.find((barber) => barber.id === activeBarberId)?.studioId,
  );
  const shopZone = studio?.timeZone;
  const timezone = shopZone ?? getTimezone();
  const range = useMemo(() => {
    const from = new Date();
    const to = new Date(from);
    to.setDate(to.getDate() + DAY_COUNT);
    return { from: from.toISOString(), to: to.toISOString() };
  }, []);

  const loadSlots = useCallback(async () => {
    if (!providerAccess || !currentUser || !activeBarberId) return;
    setLoading(true);
    setError(null);
    try {
      setSlots(await listProviderSlots(activeBarberId, range.from, range.to));
    } catch (cause: unknown) {
      setError(getErrorMessage(cause, "Availability could not be loaded. Please try again."));
    } finally {
      setLoading(false);
    }
  }, [activeBarberId, currentUser, listProviderSlots, providerAccess, range.from, range.to]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSlots();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadSlots]);

  async function addSlot() {
    setError(null);
    setMessage(null);
    if (!currentUser || !activeBarberId) {
      setError("Select a barber before adding availability.");
      return;
    }
    // The fields hold the shop's clock, which may not be the device's.
    const atShopTime = (time: Date) => {
      const wall = new Date(date);
      wall.setHours(time.getHours(), time.getMinutes(), 0, 0);
      return fromWallClock(wall, shopZone);
    };
    const startsAt = atShopTime(startTime);
    const endsAt = atShopTime(endTime);
    if (startsAt <= new Date() || startsAt >= endsAt) {
      setError("Choose a future slot with an end time after the start time.");
      return;
    }
    setSubmitting(true);
    try {
      const slot = await addProviderSlot(
        activeBarberId,
        startsAt.toISOString(),
        endsAt.toISOString(),
      );
      setSlots((current) =>
        [...current, slot].sort((left, right) => left.startsAt.localeCompare(right.startsAt)),
      );
      setMessage("Availability added.");
    } catch (cause: unknown) {
      setError(getErrorMessage(cause, "Availability could not be added. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  function confirmRemove(slot: ProviderAvailabilitySlot) {
    showAlert(
      "Remove availability?",
      `${formatDate(toWallClock(new Date(slot.startsAt), shopZone))}, ${formatTime(toWallClock(new Date(slot.startsAt), shopZone))} to ${formatTime(toWallClock(new Date(slot.endsAt), shopZone))}`,
      [
        { text: "Keep slot", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            void removeSlot(slot);
          },
        },
      ],
    );
  }

  async function removeSlot(slot: ProviderAvailabilitySlot) {
    setError(null);
    setMessage(null);
    setChangingId(slot.id);
    try {
      await removeProviderSlot(slot.id);
      setSlots((current) => current.filter((item) => item.id !== slot.id));
      setMessage("Availability removed.");
    } catch (cause: unknown) {
      setError(getErrorMessage(cause, "Availability could not be removed. Please try again."));
    } finally {
      setChangingId(null);
    }
  }

  async function reopenSlot(slot: ProviderAvailabilitySlot) {
    setError(null);
    setMessage(null);
    setChangingId(slot.id);
    try {
      const reopened = await reopenProviderSlot(slot.id);
      setSlots((current) => current.map((item) => (item.id === slot.id ? reopened : item)));
      setMessage("Time reopened for booking.");
    } catch (cause: unknown) {
      setError(getErrorMessage(cause, "The time could not be reopened. Please try again."));
    } finally {
      setChangingId(null);
    }
  }

  if (!providerAccess)
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.empty}>
          <Text style={styles.title}>Provider access required</Text>
          <Text style={styles.copy}>
            Sign in with a barber, owner, or admin account to manage availability.
          </Text>
        </View>
      </SafeAreaView>
    );

  const groups = slots.reduce<Record<string, ProviderAvailabilitySlot[]>>((result, slot) => {
    const key = getLocalDateKey(slot.startsAt, shopZone)!;
    (result[key] ??= []).push(slot);
    return result;
  }, {});
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to Today"
          onPress={() => router.back()}
        >
          <Text style={styles.back}>Back to Today</Text>
        </Pressable>
        <Text style={styles.eyebrow}>Provider schedule</Text>
        <Text style={styles.title}>Availability</Text>
        <Text style={styles.subtitle}>
          Clients book inside your weekly hours. Add single times here for extra openings.
        </Text>
        <Text accessibilityLabel={`Provider timezone ${timezone}`} style={styles.zone}>
          Times shown in {timezone}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/weekly-hours")}
          style={[styles.primary, styles.hoursButton]}
        >
          <Text style={styles.primaryText}>Set weekly hours and days off</Text>
        </Pressable>
        {(error || message) && (
          <Text accessibilityRole="alert" style={error ? styles.error : styles.success}>
            {error ?? message}
          </Text>
        )}
        {error && !loading && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry loading availability"
            onPress={() => {
              void loadSlots();
            }}
            style={styles.retry}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        )}
        {role !== "barber" && (
          <>
            <Text style={styles.sectionTitle}>Barber</Text>
            <View style={styles.barberList}>
              {barbers.map((barber) => (
                <Pressable
                  key={barber.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: activeBarberId === barber.id }}
                  onPress={() => {
                    setSelectedBarberId(barber.id);
                    setSlots([]);
                    setError(null);
                  }}
                  style={[styles.barber, activeBarberId === barber.id && styles.barberActive]}
                >
                  <Text
                    style={[
                      styles.barberText,
                      activeBarberId === barber.id && styles.barberTextActive,
                    ]}
                  >
                    {barber.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
        <View style={styles.form}>
          <Text style={styles.sectionTitle}>Add a single time</Text>
          <Text style={styles.fieldLabel}>Date</Text>
          <DateTimeField
            label="Slot date"
            mode="date"
            value={date}
            displayValue={formatDate(date)}
            onChange={setDate}
            style={styles.input}
            textStyle={styles.inputText}
          />
          <Text style={styles.fieldLabel}>Starts</Text>
          <DateTimeField
            label="Slot start time"
            mode="time"
            value={startTime}
            displayValue={formatTime(startTime)}
            onChange={setStartTime}
            style={styles.input}
            textStyle={styles.inputText}
          />
          <Text style={styles.fieldLabel}>Ends</Text>
          <DateTimeField
            label="Slot end time"
            mode="time"
            value={endTime}
            displayValue={formatTime(endTime)}
            onChange={setEndTime}
            style={styles.input}
            textStyle={styles.inputText}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: submitting, busy: submitting }}
            disabled={submitting}
            onPress={() => {
              void addSlot();
            }}
            style={[styles.primary, submitting && styles.disabled]}
          >
            <Text style={styles.primaryText}>{submitting ? "Adding..." : "Add slot"}</Text>
          </Pressable>
        </View>
        <Text style={styles.sectionTitle}>Booked and single times, next {DAY_COUNT} days</Text>
        {loading ? (
          <Text style={styles.copy}>Loading availability...</Text>
        ) : Object.keys(groups).length === 0 ? (
          <Text style={styles.copy}>Nothing booked or added in the next {DAY_COUNT} days.</Text>
        ) : (
          Object.entries(groups).map(([key, group]) => (
            <View key={key}>
              <Text style={styles.day}>
                {formatDate(toWallClock(new Date(group[0].startsAt), shopZone))}
              </Text>
              {group.map((slot) => (
                <View key={slot.id} style={styles.slot}>
                  <View style={styles.slotText}>
                    <Text style={styles.slotDate}>
                      {formatTime(toWallClock(new Date(slot.startsAt), shopZone))} -{" "}
                      {formatTime(toWallClock(new Date(slot.endsAt), shopZone))}
                    </Text>
                    <Text style={styles.copy}>
                      {slot.booked
                        ? "Booked. Can't be removed while a client has it."
                        : slot.available
                          ? "Open for booking"
                          : "Closed"}
                    </Text>
                  </View>
                  {!slot.booked && !slot.available && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Reopen slot on ${formatDate(toWallClock(new Date(slot.startsAt), shopZone))} at ${formatTime(toWallClock(new Date(slot.startsAt), shopZone))}`}
                      accessibilityState={{ disabled: changingId === slot.id }}
                      disabled={changingId === slot.id}
                      onPress={() => {
                        void reopenSlot(slot);
                      }}
                      style={[styles.remove, changingId === slot.id && styles.disabled]}
                    >
                      <Text style={styles.removeText}>Reopen</Text>
                    </Pressable>
                  )}
                  {!slot.booked && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove slot on ${formatDate(toWallClock(new Date(slot.startsAt), shopZone))} at ${formatTime(toWallClock(new Date(slot.startsAt), shopZone))}`}
                      accessibilityState={{
                        disabled: changingId === slot.id,
                        busy: changingId === slot.id,
                      }}
                      disabled={changingId === slot.id}
                      onPress={() => confirmRemove(slot)}
                      style={[styles.remove, changingId === slot.id && styles.disabled]}
                    >
                      <Text style={styles.removeText}>
                        {changingId === slot.id ? "Updating..." : "Remove"}
                      </Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  const scaled = (size: number) => size * theme.textScale;
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 18, paddingBottom: 48 },
    empty: { flex: 1, justifyContent: "center", padding: 24 },
    back: { color: theme.accent, fontWeight: "800", marginBottom: 24 },
    eyebrow: {
      color: theme.accent,
      fontSize: scaled(12),
      fontWeight: "800",
      letterSpacing: 1,
      textTransform: "uppercase",
    },
    title: { color: theme.text, fontSize: scaled(32), fontWeight: "800", marginTop: 6 },
    subtitle: { color: theme.secondaryText, fontSize: scaled(15), marginTop: 4, marginBottom: 4 },
    zone: { color: theme.secondaryText, fontSize: scaled(13), marginBottom: 18 },
    sectionTitle: {
      color: theme.text,
      fontSize: scaled(19),
      fontWeight: "800",
      marginBottom: 10,
      marginTop: 18,
    },
    barberList: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 4 },
    barber: {
      borderColor: theme.border,
      borderRadius: 9,
      borderWidth: 1,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    barberActive: { backgroundColor: theme.inverseSurface, borderColor: theme.inverseSurface },
    barberText: { color: theme.text, fontSize: scaled(14), fontWeight: "700" },
    barberTextActive: { color: theme.inverseText },
    form: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 14,
      borderWidth: 1,
      padding: 16,
    },
    input: {
      borderColor: theme.border,
      borderRadius: 9,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 46,
      marginBottom: 10,
      paddingHorizontal: 12,
    },
    inputText: { color: theme.text, fontSize: scaled(14) },
    fieldLabel: { color: theme.text, fontSize: scaled(13), fontWeight: "800", marginBottom: 6 },
    disabled: { opacity: 0.45 },
    primary: {
      alignItems: "center",
      backgroundColor: theme.inverseSurface,
      borderRadius: 10,
      justifyContent: "center",
      minHeight: 46,
      marginTop: 2,
    },
    primaryText: { color: theme.inverseText, fontWeight: "800" },
    hoursButton: { marginBottom: 14, marginTop: 0 },
    retry: {
      borderColor: theme.border,
      borderRadius: 9,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 44,
      marginBottom: 10,
      paddingHorizontal: 12,
    },
    retryText: { color: theme.text, fontWeight: "800", textAlign: "center" },
    day: { color: theme.text, fontSize: scaled(17), fontWeight: "800", marginTop: 8 },
    slot: {
      alignItems: "center",
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: "row",
      gap: 8,
      justifyContent: "space-between",
      marginTop: 8,
      padding: 14,
    },
    slotText: { flex: 1, minWidth: 0 },
    slotDate: { color: theme.text, fontSize: scaled(15), fontWeight: "800" },
    remove: {
      borderColor: theme.border,
      borderRadius: 8,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 40,
      paddingHorizontal: 10,
    },
    removeText: { color: theme.text, fontSize: scaled(13), fontWeight: "800" },
    copy: { color: theme.secondaryText, fontSize: scaled(14), lineHeight: scaled(20) },
    error: { color: theme.statusColors.negative, marginBottom: 10 },
    success: { color: theme.statusColors.positive, marginBottom: 10 },
  });
}
