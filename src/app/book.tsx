import React, { useEffect, useState } from "react";
import { BarberAvatar } from "@/components/barber-avatar";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { BarberReviews, ratingSummary } from "@/components/barber-reviews";
import { getBarberProfile, services as localServices } from "@/domain/catalog";
import { formatBookingDate, groupBookingTimes, makeDemoSlots } from "@/domain/date";
import { zoneLabel } from "@/domain/time-zone";
import { useAppStore } from "@/state/app-store";
import { isSlotTaken } from "@/state/app-store-core";
import type { Service } from "@/domain/models";
import { getDataMode } from "@/data/supabase-client";
import { useCustomerTheme } from "@/hooks/use-customer-theme";

type Step = "profile" | "service" | "time" | "review";
const BOOKING_ACTION_TIMEOUT_MS = 20000;

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  )
    return error.message;
  return "The booking service returned an unknown error. Please try again.";
}

export default function BookScreen() {
  const { barberId } = useLocalSearchParams<{ barberId?: string }>();
  // Native tabs keep this screen mounted. Remounting per visit and barber drops the
  // previous service, time, and idempotency key, and reloads the available times.
  return useIsFocused() ? <BookingFlow key={barberId} barberId={barberId} /> : null;
}

function BookingFlow({ barberId }: { barberId?: string }) {
  const router = useRouter();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const {
    bookings,
    addBooking,
    createBooking,
    listServices,
    listOpenTimes,
    barbers,
    studios,
    catalogLoading,
    catalogError,
  } = useAppStore();
  const live = getDataMode() === "supabase";
  const localProfile = barberId ? getBarberProfile(barberId) : undefined;
  const liveBarber = barberId ? barbers.find((item) => item.id === barberId) : undefined;
  const liveStudio = liveBarber
    ? studios.find((item) => item.id === liveBarber.studioId)
    : undefined;
  const profile = live
    ? liveBarber && liveStudio
      ? { barber: liveBarber, studio: liveStudio }
      : undefined
    : localProfile;
  const [step, setStep] = useState<Step>("profile");
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [selectedTime, setSelectedTime] = useState("");
  const [availableServices, setAvailableServices] = useState<Service[]>(live ? [] : localServices);
  const [times, setTimes] = useState<string[]>(() => (live ? [] : makeDemoSlots()));
  const [loading, setLoading] = useState(live);
  const [error, setError] = useState<string | null>(null);
  const [timesLoading, setTimesLoading] = useState(false);
  const [timesError, setTimesError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [idempotencyKey] = useState(
    () => `booking-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  useEffect(() => {
    if (!live || !barberId) return;
    let active = true;
    listServices(barberId)
      .then((nextServices) => {
        if (active) setAvailableServices(nextServices);
      })
      .catch((nextError: unknown) => {
        if (active) setError(getErrorMessage(nextError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [barberId, listServices, live]);

  if (!profile) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.empty}>
          <Text style={styles.title}>Barber profile unavailable</Text>
          <Text style={styles.copy}>
            This studio could not be loaded. Return to Find and choose another profile.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace("/find")}
            style={styles.primary}
          >
            <Text style={styles.primaryText}>Back to Find</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }
  const currentProfile = profile;
  const timeZone = profile.studio.timeZone;
  const groupedTimes = groupBookingTimes(times, timeZone);
  const shopZone = times.length > 0 ? zoneLabel(times[0], timeZone) : "";

  // Open times depend on the service's length, so they load once a service is chosen, and
  // again on returning from review in case the chosen time was taken meanwhile.
  async function loadTimes(service: Service) {
    if (!live || !barberId) return;
    setTimesLoading(true);
    setTimesError(null);
    setTimes([]);
    try {
      setTimes(await listOpenTimes(barberId, service.id));
    } catch (nextError) {
      setTimesError(getErrorMessage(nextError));
    } finally {
      setTimesLoading(false);
    }
  }

  function chooseService(service: Service) {
    setSelectedService(service);
    setSelectedTime("");
    setStep("time");
    void loadTimes(service);
  }

  async function confirm() {
    if (!selectedService || !selectedTime) return;
    setConfirming(true);
    setError(null);
    try {
      if (!live) {
        const id = addBooking({
          serviceId: selectedService.id,
          serviceName: selectedService.name,
          barberId: currentProfile.barber.id,
          barberName: currentProfile.barber.name,
          studioId: currentProfile.studio.id,
          studioName: currentProfile.studio.name,
          startsAt: selectedTime,
          price: selectedService.price,
        });
        router.replace({ pathname: "/confirmation/[id]", params: { id } });
        return;
      }
      const booking = await Promise.race([
        createBooking(
          {
            serviceId: selectedService.id,
            barberId: currentProfile.barber.id,
            startsAt: selectedTime,
          },
          idempotencyKey,
        ),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("The booking request is taking too long. Please try again.")),
            BOOKING_ACTION_TIMEOUT_MS,
          ),
        ),
      ]);
      router.replace({ pathname: "/confirmation/[id]", params: { id: booking.id } });
    } catch (nextError) {
      setError(getErrorMessage(nextError));
    } finally {
      setConfirming(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace("/find")}
          style={styles.back}
        >
          <Text style={styles.link}>Back to Find</Text>
        </Pressable>
        <View style={styles.profile}>
          <BarberAvatar
            name={profile.barber.name}
            photoUrl={profile.barber.photoUrl}
            size={74}
            style={styles.avatar}
          />
          <Text style={[styles.title, styles.profileTitle]}>{profile.barber.name}</Text>
          <Text style={[styles.meta, styles.profileMeta]}>
            {[
              profile.studio.name,
              profile.barber.reviewCount === undefined
                ? profile.barber.rating > 0 && `${profile.barber.rating} stars`
                : ratingSummary(profile.barber.rating, profile.barber.reviewCount),
            ]
              .filter(Boolean)
              .join(" • ")}
          </Text>
          <Text style={[styles.meta, styles.profileMeta]}>
            {[profile.studio.address, profile.studio.distance].filter(Boolean).join(" • ")}
          </Text>
          {profile.barber.specialty !== "" && (
            <Text style={styles.specialty}>{profile.barber.specialty}</Text>
          )}
        </View>

        {catalogLoading || loading ? (
          <Text style={styles.copy}>Loading services...</Text>
        ) : (error && step !== "review") || catalogError ? (
          <Text accessibilityRole="alert" style={styles.copy}>
            {error ?? catalogError}
          </Text>
        ) : (
          <>
            {step === "profile" && (
              <>
                <Text style={styles.sectionTitle}>Services</Text>
                {availableServices.length === 0 ? (
                  <Text style={styles.copy}>No services are available for this barber.</Text>
                ) : (
                  availableServices.map((service) => (
                    <Pressable
                      key={service.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Choose ${service.name}, ${service.durationMinutes} minutes, $${service.price}`}
                      onPress={() => chooseService(service)}
                      style={styles.row}
                    >
                      <View>
                        <Text style={styles.rowTitle}>{service.name}</Text>
                        <Text style={styles.meta}>{service.durationMinutes} minutes</Text>
                      </View>
                      <Text style={styles.price}>${service.price}</Text>
                    </Pressable>
                  ))
                )}
              </>
            )}
          </>
        )}
        {step === "service" && <Text style={styles.sectionTitle}>Choose a service</Text>}
        {step === "time" && (
          <>
            <Text style={styles.sectionTitle}>Choose a time</Text>
            <Text style={styles.copy}>
              Select an available appointment for {selectedService?.name}.
            </Text>
            {shopZone !== "" && (
              <Text style={styles.copy}>Times are local to the shop ({shopZone}).</Text>
            )}
            {timesLoading ? (
              <Text style={styles.copy}>Loading open times...</Text>
            ) : timesError ? (
              <>
                <Text accessibilityRole="alert" style={styles.copy}>
                  {timesError}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => selectedService && void loadTimes(selectedService)}
                  style={styles.secondary}
                >
                  <Text style={styles.secondaryText}>Try again</Text>
                </Pressable>
              </>
            ) : groupedTimes.length === 0 ? (
              <Text style={styles.copy}>
                No open times in the next 2 weeks. Try another service or check back later.
              </Text>
            ) : (
              groupedTimes.map((group) => (
                <View key={group.date}>
                  <Text style={styles.meta}>{group.label}</Text>
                  <View style={styles.grid}>
                    {group.times.map(({ value, label }) => {
                      const taken = !live && isSlotTaken(bookings, currentProfile.barber.id, value);
                      return (
                        <Pressable
                          key={value}
                          disabled={taken}
                          accessibilityRole="button"
                          accessibilityState={{ selected: selectedTime === value, disabled: taken }}
                          onPress={() => setSelectedTime(value)}
                          style={[
                            styles.timeButton,
                            selectedTime === value && styles.active,
                            taken && styles.taken,
                          ]}
                        >
                          <Text
                            style={[styles.timeText, selectedTime === value && styles.activeText]}
                          >
                            {label}
                            {taken ? " (Taken)" : ""}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))
            )}
          </>
        )}
        {step === "review" && selectedService && (
          <View>
            <Text style={styles.sectionTitle}>Review appointment</Text>
            <View style={styles.review}>
              <Text style={styles.rowTitle}>{selectedService.name}</Text>
              <Text style={styles.meta}>{selectedService.durationMinutes} minutes</Text>
              <Text style={styles.meta}>{formatBookingDate(selectedTime, timeZone)}</Text>
              <Text style={styles.meta}>
                {profile.studio.name} • {profile.studio.address}
              </Text>
              <Text style={styles.price}>${selectedService.price}</Text>
            </View>
          </View>
        )}

        {error && step === "review" && (
          <Text accessibilityRole="alert" style={styles.copy}>
            {error}
          </Text>
        )}
        <View style={styles.actions}>
          {step === "profile" ? null : (
            <Pressable
              accessibilityRole="button"
              disabled={confirming}
              onPress={() => {
                setError(null);
                if (step === "review") {
                  setStep("time");
                  setSelectedTime("");
                  if (selectedService) void loadTimes(selectedService);
                } else setStep("profile");
              }}
              style={styles.secondary}
            >
              <Text style={styles.secondaryText}>Back</Text>
            </Pressable>
          )}
          {step === "time" && (
            <Pressable
              accessibilityRole="button"
              disabled={!selectedTime}
              onPress={() => setStep("review")}
              style={[styles.primary, !selectedTime && styles.disabled]}
            >
              <Text style={styles.primaryText}>Review booking</Text>
            </Pressable>
          )}
          {step === "review" && (
            <Pressable
              accessibilityRole="button"
              disabled={confirming}
              onPress={() => void confirm()}
              style={[styles.primary, confirming && styles.disabled]}
            >
              <Text style={styles.primaryText}>
                {confirming ? "Submitting request..." : error ? "Try again" : "Confirm request"}
              </Text>
            </Pressable>
          )}
        </View>
        {step !== "review" && (
          <BarberReviews barberId={profile.barber.id} barberName={profile.barber.name} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 18, paddingBottom: 50 },
    back: { minHeight: 44, justifyContent: "center" },
    link: { color: theme.accent, fontWeight: "800", fontSize: 14 * theme.textScale },
    profile: {
      backgroundColor: theme.inverseSurface,
      borderRadius: 20,
      padding: 20,
      alignItems: "center",
      marginBottom: 20,
    },
    avatar: { marginBottom: 12 },
    title: {
      color: theme.text,
      fontSize: 26 * theme.textScale,
      fontWeight: "800",
      textAlign: "center",
    },
    profileTitle: { color: theme.inverseText },
    meta: { color: theme.secondaryText, marginTop: 5, fontSize: 14 * theme.textScale },
    profileMeta: { color: theme.inverseText },
    specialty: {
      color: theme.inverseAccent,
      fontWeight: "800",
      marginTop: 12,
      fontSize: 14 * theme.textScale,
    },
    profileSpecialty: { marginTop: 0, marginBottom: 8 },
    sectionTitle: {
      color: theme.text,
      fontSize: 20 * theme.textScale,
      fontWeight: "800",
      marginBottom: 12,
    },
    row: {
      backgroundColor: theme.surface,
      borderRadius: 14,
      padding: 16,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 8,
      minHeight: 64,
    },
    rowTitle: { color: theme.text, fontWeight: "800", fontSize: 16 * theme.textScale },
    price: { color: theme.text, fontWeight: "800", fontSize: 16 * theme.textScale },
    copy: {
      color: theme.secondaryText,
      lineHeight: 20 * theme.textScale,
      marginBottom: 12,
      fontSize: 14 * theme.textScale,
    },
    grid: { gap: 8 },
    timeButton: {
      backgroundColor: theme.surface,
      borderRadius: 12,
      padding: 14,
      minHeight: 52,
      justifyContent: "center",
    },
    timeText: { color: theme.text, fontWeight: "700", fontSize: 14 * theme.textScale },
    active: { backgroundColor: theme.inverseSurface },
    activeText: { color: theme.inverseText },
    taken: { opacity: 0.4 },
    review: { backgroundColor: theme.surface, borderRadius: 16, padding: 18, gap: 6 },
    policy: {
      color: "#8C4A1D",
      backgroundColor: "#FCE7D5",
      padding: 10,
      borderRadius: 10,
      marginTop: 10,
      fontSize: 14 * theme.textScale,
    },
    actions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 20 },
    primary: {
      minHeight: 48,
      paddingHorizontal: 18,
      borderRadius: 12,
      backgroundColor: theme.inverseSurface,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryText: { color: theme.inverseText, fontWeight: "800", fontSize: 14 * theme.textScale },
    secondary: {
      minHeight: 48,
      paddingHorizontal: 18,
      borderRadius: 12,
      backgroundColor: theme.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryText: { color: theme.text, fontWeight: "800", fontSize: 14 * theme.textScale },
    disabled: { opacity: 0.45 },
    empty: { padding: 24 },
  });
}
