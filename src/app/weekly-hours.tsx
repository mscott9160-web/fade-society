import React, { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { DateTimeField } from "@/components/date-time-field";
import { useAppStore } from "@/state/app-store";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import type { WeeklySchedule } from "@/domain/models";
import { getErrorMessage } from "@/domain/error";
import {
  DAY_NAMES,
  GAP_CHOICES,
  dateToDay,
  dateToTime,
  formatClock,
  formatDay,
  timeToDate,
  toDayPlans,
  toWeeklyHours,
  type DayPlan,
} from "@/domain/weekly-hours";

const PROVIDER_ROLES = ["barber", "owner", "admin"];

export default function WeeklyHoursScreen() {
  const router = useRouter();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const { role, currentUser, barbers, getWeeklySchedule, setWeeklyHours, setDayOff } =
    useAppStore();
  const providerAccess = PROVIDER_ROLES.includes(role);
  const [selectedBarberId, setSelectedBarberId] = useState<string | undefined>(undefined);
  const barberId = role === "barber" ? currentUser?.id : (selectedBarberId ?? barbers[0]?.id);
  const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
  const [plans, setPlans] = useState<DayPlan[]>(() => toDayPlans([]));
  const [gap, setGap] = useState(0);
  const [dayOff, setDayOffDate] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Results show beside the button that caused them, which may be far down the page.
  const [noticeAt, setNoticeAt] = useState<"top" | "hours" | "daysOff">("top");

  const show = useCallback((next: WeeklySchedule) => {
    setSchedule(next);
    setPlans(toDayPlans(next.hours));
    setGap(next.bufferMinutes);
  }, []);

  const load = useCallback(async () => {
    if (!providerAccess || !barberId) return;
    setLoading(true);
    setError(null);
    setNoticeAt("top");
    try {
      show(await getWeeklySchedule(barberId));
    } catch (cause: unknown) {
      setError(getErrorMessage(cause, "Your hours could not be loaded. Please try again."));
    } finally {
      setLoading(false);
    }
  }, [barberId, getWeeklySchedule, providerAccess, show]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  function change(weekday: number, update: Partial<DayPlan>) {
    setMessage(null);
    setPlans((current) =>
      current.map((plan) => (plan.weekday === weekday ? { ...plan, ...update } : plan)),
    );
  }

  async function save() {
    if (!barberId) return;
    setError(null);
    setMessage(null);
    setNoticeAt("hours");
    const result = toWeeklyHours(plans);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setSaving(true);
    try {
      show(await setWeeklyHours(barberId, result.hours, gap));
      setMessage("Hours saved. Clients can book inside them right away.");
    } catch (cause: unknown) {
      setError(getErrorMessage(cause, "Your hours could not be saved. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  async function toggleDayOff(day: string, off: boolean) {
    if (!barberId) return;
    setError(null);
    setMessage(null);
    setNoticeAt("daysOff");
    setSaving(true);
    try {
      show(await setDayOff(barberId, day, off));
      setMessage(off ? `${formatDay(day)} is now a day off.` : `${formatDay(day)} is open again.`);
    } catch (cause: unknown) {
      setError(getErrorMessage(cause, "The day off could not be changed. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  if (!providerAccess)
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.empty}>
          <Text style={styles.title}>Provider access required</Text>
          <Text style={styles.copy}>
            Sign in with a barber, owner, or admin account to set weekly hours.
          </Text>
        </View>
      </SafeAreaView>
    );

  const timeField = (
    shortLabel: string,
    label: string,
    value: string,
    onChange: (next: string) => void,
  ) => (
    <View style={styles.timeColumn}>
      <Text style={styles.fieldLabel}>{shortLabel}</Text>
      <DateTimeField
        label={label}
        mode="time"
        value={timeToDate(value)}
        displayValue={formatClock(value)}
        onChange={(next) => onChange(dateToTime(next))}
        style={styles.input}
        textStyle={styles.inputText}
      />
    </View>
  );

  const notice = (place: typeof noticeAt) =>
    noticeAt === place &&
    (error || message) && (
      <Text accessibilityRole="alert" style={error ? styles.error : styles.success}>
        {error ?? message}
      </Text>
    );

  const ready = !loading && schedule !== null;
  const noZone = ready && !schedule.timeZone;
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to Availability"
          onPress={() => router.replace("/availability")}
        >
          <Text style={styles.back}>Back to Availability</Text>
        </Pressable>
        <Text style={styles.eyebrow}>Provider schedule</Text>
        <Text style={styles.title}>Weekly hours</Text>
        <Text style={styles.subtitle}>
          Clients can book any time inside these hours, up to 2 weeks ahead. Start times are every
          15 minutes, wherever the service fits.
        </Text>
        {schedule?.timeZone && <Text style={styles.zone}>Times are in {schedule.timeZone}</Text>}
        {notice("top")}
        {error && !ready && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void load();
            }}
            style={styles.secondary}
          >
            <Text style={styles.secondaryText}>Retry</Text>
          </Pressable>
        )}
        {role !== "barber" && (
          <View style={styles.chips}>
            {barbers.map((barber) => (
              <Pressable
                key={barber.id}
                accessibilityRole="button"
                accessibilityState={{ selected: barberId === barber.id }}
                onPress={() => {
                  setSelectedBarberId(barber.id);
                  setSchedule(null);
                  setMessage(null);
                }}
                style={[styles.chip, barberId === barber.id && styles.chipActive]}
              >
                <Text style={[styles.chipText, barberId === barber.id && styles.chipTextActive]}>
                  {barber.name}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        {loading && <Text style={styles.copy}>Loading your hours...</Text>}
        {noZone && (
          <Text style={styles.copy}>
            Your shop&apos;s time zone isn&apos;t set yet, so weekly hours can&apos;t be used. Ask
            the shop owner to set it. Until then, add single times on the Availability screen.
          </Text>
        )}
        {ready && !noZone && (
          <>
            {plans.map((plan) => {
              const day = DAY_NAMES[plan.weekday];
              return (
                <View key={plan.weekday} style={styles.day}>
                  <View style={styles.dayHeader}>
                    <Text style={styles.dayName}>{day}</Text>
                    <Pressable
                      accessibilityRole="switch"
                      accessibilityLabel={`${day} open`}
                      accessibilityState={{ checked: plan.open }}
                      onPress={() => change(plan.weekday, { open: !plan.open })}
                      style={[styles.chip, plan.open && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, plan.open && styles.chipTextActive]}>
                        {plan.open ? "Open" : "Closed"}
                      </Text>
                    </Pressable>
                  </View>
                  {plan.open && (
                    <>
                      <View style={styles.timeRow}>
                        {timeField("Opens", `${day} opens`, plan.opens, (opens) =>
                          change(plan.weekday, { opens }),
                        )}
                        {timeField("Closes", `${day} closes`, plan.closes, (closes) =>
                          change(plan.weekday, { closes }),
                        )}
                      </View>
                      <Pressable
                        accessibilityRole="switch"
                        accessibilityLabel={`${day} break`}
                        accessibilityState={{ checked: plan.hasBreak }}
                        onPress={() => change(plan.weekday, { hasBreak: !plan.hasBreak })}
                      >
                        <Text style={styles.link}>
                          {plan.hasBreak ? "Remove break" : "Add a break"}
                        </Text>
                      </Pressable>
                      {plan.hasBreak && (
                        <View style={styles.timeRow}>
                          {timeField(
                            "Break starts",
                            `${day} break starts`,
                            plan.breakStarts,
                            (breakStarts) => change(plan.weekday, { breakStarts }),
                          )}
                          {timeField(
                            "Break ends",
                            `${day} break ends`,
                            plan.breakEnds,
                            (breakEnds) => change(plan.weekday, { breakEnds }),
                          )}
                        </View>
                      )}
                    </>
                  )}
                </View>
              );
            })}

            <Text style={styles.sectionTitle}>Time between appointments</Text>
            <Text style={styles.copy}>For cleanup. Clients can&apos;t book inside this gap.</Text>
            <View style={styles.chips}>
              {GAP_CHOICES.map((minutes) => (
                <Pressable
                  key={minutes}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: gap === minutes }}
                  onPress={() => {
                    setGap(minutes);
                    setMessage(null);
                  }}
                  style={[styles.chip, gap === minutes && styles.chipActive]}
                >
                  <Text style={[styles.chipText, gap === minutes && styles.chipTextActive]}>
                    {minutes === 0 ? "No gap" : `${minutes} min`}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saving, busy: saving }}
              disabled={saving}
              onPress={() => {
                void save();
              }}
              style={[styles.primary, saving && styles.disabled]}
            >
              <Text style={styles.primaryText}>{saving ? "Saving..." : "Save weekly hours"}</Text>
            </Pressable>
            {notice("hours")}
            <Text style={styles.note}>
              Appointments already booked stay booked, even if they fall outside new hours.
            </Text>

            <Text style={styles.sectionTitle}>Days off</Text>
            <Text style={styles.copy}>Holidays or days away. No new bookings on these days.</Text>
            <View style={styles.timeRow}>
              <View style={styles.timeColumn}>
                <DateTimeField
                  label="Day off date"
                  mode="date"
                  value={dayOff}
                  displayValue={formatDay(dateToDay(dayOff))}
                  onChange={setDayOffDate}
                  style={styles.input}
                  textStyle={styles.inputText}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: saving }}
                disabled={saving}
                onPress={() => {
                  void toggleDayOff(dateToDay(dayOff), true);
                }}
                style={[styles.secondary, saving && styles.disabled]}
              >
                <Text style={styles.secondaryText}>Add day off</Text>
              </Pressable>
            </View>
            {notice("daysOff")}
            {schedule.daysOff.length === 0 ? (
              <Text style={styles.copy}>No days off coming up.</Text>
            ) : (
              schedule.daysOff.map((day) => (
                <View key={day} style={styles.dayOff}>
                  <Text style={styles.dayOffText}>{formatDay(day)}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove day off ${formatDay(day)}`}
                    accessibilityState={{ disabled: saving }}
                    disabled={saving}
                    onPress={() => {
                      void toggleDayOff(day, false);
                    }}
                    style={[styles.secondary, saving && styles.disabled]}
                  >
                    <Text style={styles.secondaryText}>Remove</Text>
                  </Pressable>
                </View>
              ))
            )}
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
      maxWidth: 640,
      width: "100%",
      alignSelf: "center",
    },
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
    subtitle: {
      color: theme.secondaryText,
      fontSize: scaled(15),
      lineHeight: scaled(21),
      marginTop: 4,
      marginBottom: 4,
    },
    zone: { color: theme.secondaryText, fontSize: scaled(13), marginBottom: 14 },
    sectionTitle: {
      color: theme.text,
      fontSize: scaled(19),
      fontWeight: "800",
      marginBottom: 4,
      marginTop: 24,
    },
    copy: { color: theme.secondaryText, fontSize: scaled(14), lineHeight: scaled(20) },
    note: { color: theme.secondaryText, fontSize: scaled(13), marginTop: 8 },
    error: { color: theme.statusColors.negative, fontWeight: "700", marginVertical: 10 },
    success: { color: theme.statusColors.positive, fontWeight: "700", marginVertical: 10 },
    day: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      gap: 8,
      marginTop: 10,
      padding: 14,
    },
    dayHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
    dayName: { color: theme.text, fontSize: scaled(16), fontWeight: "800" },
    timeRow: { alignItems: "flex-end", flexDirection: "row", gap: 10 },
    timeColumn: { flex: 1 },
    fieldLabel: {
      color: theme.text,
      fontSize: scaled(13),
      fontWeight: "800",
      marginBottom: 6,
    },
    input: {
      borderColor: theme.border,
      borderRadius: 9,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 44,
      paddingHorizontal: 12,
    },
    inputText: { color: theme.text, fontSize: scaled(14) },
    link: { color: theme.accent, fontSize: scaled(14), fontWeight: "800", paddingVertical: 6 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
    chip: {
      borderColor: theme.border,
      borderRadius: 9,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 40,
      paddingHorizontal: 12,
    },
    chipActive: { backgroundColor: theme.inverseSurface, borderColor: theme.inverseSurface },
    chipText: { color: theme.text, fontSize: scaled(14), fontWeight: "700" },
    chipTextActive: { color: theme.inverseText },
    primary: {
      alignItems: "center",
      backgroundColor: theme.inverseSurface,
      borderRadius: 10,
      justifyContent: "center",
      minHeight: 48,
      marginTop: 20,
    },
    primaryText: { color: theme.inverseText, fontWeight: "800" },
    secondary: {
      alignItems: "center",
      borderColor: theme.border,
      borderRadius: 9,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 44,
      paddingHorizontal: 14,
    },
    secondaryText: { color: theme.text, fontWeight: "800" },
    disabled: { opacity: 0.45 },
    dayOff: {
      alignItems: "center",
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 8,
      padding: 12,
    },
    dayOffText: { color: theme.text, fontSize: scaled(15), fontWeight: "700" },
  });
}
