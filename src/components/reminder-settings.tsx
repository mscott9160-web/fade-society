import React, { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { getDataMode } from "@/data/supabase-client";
import { createSupabaseRepositories } from "@/data/repository-factory";
import { getErrorMessage } from "@/domain/error";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { getReminderPermission, linkThisPhone } from "@/notifications/phone-reminders";

type Theme = ReturnType<typeof useCustomerTheme>;

const onPhone = Platform.OS === "ios" || Platform.OS === "android";
export const REMINDER_TIMING = "24 hours and 2 hours before each confirmed appointment";

/** Turns reminders on for the account and, on a phone, links this phone. */
async function turnOnReminders(): Promise<string> {
  const reminders = createSupabaseRepositories().reminder;
  await reminders.setRemindersEnabled(true);
  try {
    const linked = await linkThisPhone(reminders, { ask: true });
    return linked
      ? `Reminders are on. We'll notify this phone ${REMINDER_TIMING}.`
      : `Reminders are on. We'll email you ${REMINDER_TIMING}.`;
  } catch (error) {
    return `${getErrorMessage(error)} Until then we'll email your reminders.`;
  }
}

/** The Reminders section of Settings. Live app only. */
export function ReminderSettings() {
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const live = getDataMode() === "supabase";

  useEffect(() => {
    if (!live) return;
    let active = true;
    createSupabaseRepositories()
      .reminder.getRemindersEnabled()
      .then((value) => {
        if (active) setEnabled(value);
      })
      .catch((error: unknown) => {
        if (active) setMessage(getErrorMessage(error, "Reminder settings could not be loaded."));
      });
    return () => {
      active = false;
    };
  }, [live]);

  if (!live) return null;

  async function change(value: boolean) {
    setSaving(true);
    setMessage(null);
    try {
      if (value) setMessage(await turnOnReminders());
      else {
        await createSupabaseRepositories().reminder.setRemindersEnabled(false);
        setMessage("Reminders are off.");
      }
      setEnabled(value);
    } catch (error) {
      setMessage(getErrorMessage(error, "Reminders could not be changed. Try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Reminders</Text>
      <View style={styles.row}>
        <View style={styles.copy}>
          <Text style={styles.rowTitle}>Appointment reminders</Text>
          <Text style={styles.rowDescription}>
            {onPhone
              ? `A notification ${REMINDER_TIMING}, or an email if notifications are off.`
              : `An email ${REMINDER_TIMING}.`}
          </Text>
        </View>
        <Switch
          testID="Appointment reminders switch"
          accessibilityRole="switch"
          accessibilityLabel="Appointment reminders"
          accessibilityState={{ checked: enabled === true, disabled: enabled === null || saving }}
          disabled={enabled === null || saving}
          value={enabled === true}
          onValueChange={(value) => void change(value)}
          trackColor={{ false: "#D8CEC2", true: theme.accent }}
          thumbColor={enabled ? theme.text : "#FFFFFF"}
          style={styles.switch}
        />
      </View>
      {message && (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {message}
        </Text>
      )}
    </View>
  );
}

/** Offered after booking, on phones that have never been asked about notifications. */
export function ReminderOffer() {
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (getDataMode() !== "supabase" || !onPhone) return;
    let active = true;
    getReminderPermission()
      .then((permission) => {
        if (active) setShow(permission === "undetermined");
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!show) return null;

  async function accept() {
    setBusy(true);
    try {
      setMessage(await turnOnReminders());
    } catch (error) {
      setMessage(
        getErrorMessage(error, "Reminders could not be turned on. Try again in Settings."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.offer}>
      <Text style={styles.rowTitle}>Get a reminder before your cut</Text>
      {message ? (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {message}
        </Text>
      ) : (
        <>
          <Text style={styles.rowDescription}>
            We&apos;ll notify you {REMINDER_TIMING}. You can turn this off in Settings.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => void accept()}
            style={styles.offerButton}
          >
            <Text style={styles.offerButtonText}>
              {busy ? "Turning on..." : "Turn on reminders"}
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

function createStyles(theme: Theme) {
  const scaled = (size: number) => size * theme.textScale;
  return StyleSheet.create({
    section: { backgroundColor: theme.surface, borderRadius: 18, padding: 16, marginTop: 14 },
    sectionTitle: { color: theme.text, fontSize: scaled(17), fontWeight: "800", marginBottom: 8 },
    row: {
      minHeight: 64,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    switch: { alignSelf: "center" },
    copy: { flex: 1, paddingRight: 12 },
    rowTitle: { color: theme.text, fontWeight: "800", fontSize: scaled(14) },
    rowDescription: { color: theme.secondaryText, fontSize: scaled(12), marginTop: 4 },
    message: { color: theme.text, fontSize: scaled(13), marginTop: 8 },
    offer: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderWidth: 1,
      borderRadius: 18,
      gap: 6,
      marginTop: 16,
      padding: 18,
    },
    offerButton: {
      minHeight: 46,
      borderRadius: 10,
      backgroundColor: theme.inverseSurface,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 8,
    },
    offerButtonText: { color: theme.inverseText, fontWeight: "800", fontSize: scaled(14) },
  });
}
