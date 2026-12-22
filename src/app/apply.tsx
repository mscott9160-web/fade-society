import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  createSupabaseApplicationRepository,
  type BarberApplication,
} from "@/data/supabase-application-repository";
import { getDataMode } from "@/data/supabase-client";
import { deviceTimeZone, parseServiceRows, type ServiceRow } from "@/domain/barber-application";
import { getErrorMessage } from "@/domain/error";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { useAppStore } from "@/state/app-store";

type Theme = ReturnType<typeof useCustomerTheme>;
const EMPTY_ROW: ServiceRow = { name: "", minutes: "", price: "" };

/** A client applies to list their chair; the team checks it by hand. */
export default function ApplyScreen() {
  const router = useRouter();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const { role, retryAuthBootstrap, refreshCatalog } = useAppStore();
  const live = getDataMode() === "supabase";
  const [application, setApplication] = useState<BarberApplication | null | undefined>(
    live ? undefined : null,
  );
  const [editing, setEditing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!live) return;
    let active = true;
    createSupabaseApplicationRepository()
      .getMyApplication()
      .then((found) => {
        if (active) setApplication(found);
      })
      .catch((cause: unknown) => {
        if (active) setLoadError(getErrorMessage(cause, "Your application could not be loaded."));
      });
    return () => {
      active = false;
    };
  }, [live]);

  const back = (
    <Pressable accessibilityRole="button" onPress={() => router.replace("/profile")}>
      <Text style={styles.back}>Back to profile</Text>
    </Pressable>
  );

  let body: React.ReactNode;
  if (!live) {
    body = <Text style={styles.copy}>Barber applications work in the live app.</Text>;
  } else if (loadError) {
    body = (
      <Text accessibilityRole="alert" style={styles.copy}>
        {loadError}
      </Text>
    );
  } else if (application === undefined) {
    body = <Text style={styles.copy}>Loading...</Text>;
  } else if (application?.status === "approved") {
    body = (
      <>
        <Text style={styles.copy}>
          You&apos;re approved. Welcome to Fade Society! Next, set your weekly hours so clients can
          book you.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void (async () => {
              if (role === "customer") await retryAuthBootstrap().catch(() => undefined);
              await refreshCatalog().catch(() => undefined);
              router.replace("/weekly-hours");
            })();
          }}
          style={styles.primary}
        >
          <Text style={styles.primaryText}>Set my hours</Text>
        </Pressable>
      </>
    );
  } else if (application?.status === "pending" && !editing) {
    body = (
      <>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>We&apos;re checking your application</Text>
          <Text style={styles.copy}>
            Sent {new Date(application.submittedAt).toLocaleDateString()}. We usually reply within 2
            working days, and may call {application.phone} to check your details. You&apos;ll stay
            hidden from clients until you&apos;re approved.
          </Text>
          <Text style={styles.copy}>
            {application.shopName}, {application.shopAddress}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setEditing(true)}
          style={styles.secondary}
        >
          <Text style={styles.secondaryText}>Change my application</Text>
        </Pressable>
      </>
    );
  } else {
    body = (
      <ApplicationForm
        earlier={application ?? undefined}
        onSent={(sent) => {
          setApplication(sent);
          setEditing(false);
        }}
        styles={styles}
        theme={theme}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {back}
        <Text accessibilityRole="header" style={styles.title}>
          List your chair
        </Text>
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

function ApplicationForm({
  earlier,
  onSent,
  styles,
  theme,
}: {
  earlier?: BarberApplication;
  onSent: (application: BarberApplication) => void;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  const [shopName, setShopName] = useState(earlier?.shopName ?? "");
  const [shopAddress, setShopAddress] = useState(earlier?.shopAddress ?? "");
  const [phone, setPhone] = useState(earlier?.phone ?? "");
  const [specialty, setSpecialty] = useState(earlier?.specialty ?? "");
  const [portfolioUrl, setPortfolioUrl] = useState(earlier?.portfolioUrl ?? "");
  const [note, setNote] = useState(earlier?.note ?? "");
  const [rows, setRows] = useState<ServiceRow[]>(
    earlier?.services.length
      ? earlier.services.map((service) => ({
          name: service.name,
          minutes: String(service.minutes),
          price: (service.price_cents / 100).toFixed(2),
        }))
      : [{ ...EMPTY_ROW }],
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timeZone = earlier?.timeZone ?? deviceTimeZone();

  const setRow = (index: number, change: Partial<ServiceRow>) =>
    setRows((current) => current.map((row, at) => (at === index ? { ...row, ...change } : row)));

  async function send() {
    setError(null);
    if (shopName.trim().length < 2) return setError("Enter your shop's name.");
    if (shopAddress.trim().length < 5) return setError("Enter the shop's full address.");
    if (phone.replace(/\D/g, "").length < 7)
      return setError("Enter a phone number we can call to check your details.");
    const parsed = parseServiceRows(rows);
    if ("error" in parsed) return setError(parsed.error);
    setSending(true);
    try {
      const input = {
        shopName,
        shopAddress,
        timeZone,
        phone,
        specialty,
        portfolioUrl,
        note,
        services: parsed.services,
      };
      await createSupabaseApplicationRepository().submitApplication(input);
      onSent({ ...input, status: "pending", submittedAt: new Date().toISOString() });
    } catch (cause) {
      setError(getErrorMessage(cause, "Your application could not be sent. Please try again."));
    } finally {
      setSending(false);
    }
  }

  const field = (
    label: string,
    value: string,
    onChange: (text: string) => void,
    extra: Partial<React.ComponentProps<typeof TextInput>> = {},
  ) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholderTextColor={theme.secondaryText}
        style={styles.input}
        {...extra}
      />
    </View>
  );

  return (
    <>
      {earlier?.status === "declined" && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Your last application wasn&apos;t approved</Text>
          <Text style={styles.copy}>{earlier.declineReason}</Text>
          <Text style={styles.copy}>Fix the details below and send it again.</Text>
        </View>
      )}
      <Text style={styles.copy}>
        Tell us about your shop. We check every barber by hand before clients can find you, and may
        call to confirm your details. Clients can&apos;t see this form.
      </Text>
      {field("Shop name", shopName, setShopName, { maxLength: 80 })}
      {field("Shop address", shopAddress, setShopAddress, {
        maxLength: 200,
        placeholder: "Street, city, state",
      })}
      {field("Phone", phone, setPhone, {
        maxLength: 30,
        keyboardType: "phone-pad",
        autoComplete: "tel",
      })}
      {field("What you're known for (optional)", specialty, setSpecialty, {
        maxLength: 80,
        placeholder: "Fades, beard work, kids' cuts...",
      })}
      {field("Instagram or portfolio link (optional)", portfolioUrl, setPortfolioUrl, {
        maxLength: 300,
        autoCapitalize: "none",
        keyboardType: "url",
        placeholder: "https://",
      })}

      <Text style={styles.label}>Services and prices</Text>
      <Text style={styles.hint}>Up to 8. You can change them later.</Text>
      {rows.map((row, index) => (
        <View key={index} style={styles.serviceRow}>
          <TextInput
            accessibilityLabel={`Service ${index + 1} name`}
            value={row.name}
            onChangeText={(name) => setRow(index, { name })}
            placeholder="Skin fade"
            placeholderTextColor={theme.secondaryText}
            maxLength={60}
            style={[styles.input, styles.serviceName]}
          />
          <TextInput
            accessibilityLabel={`Service ${index + 1} minutes`}
            value={row.minutes}
            onChangeText={(minutes) => setRow(index, { minutes })}
            placeholder="min"
            placeholderTextColor={theme.secondaryText}
            keyboardType="number-pad"
            maxLength={3}
            style={[styles.input, styles.serviceSmall]}
          />
          <TextInput
            accessibilityLabel={`Service ${index + 1} price in dollars`}
            value={row.price}
            onChangeText={(price) => setRow(index, { price })}
            placeholder="$"
            placeholderTextColor={theme.secondaryText}
            keyboardType="decimal-pad"
            maxLength={8}
            style={[styles.input, styles.serviceSmall]}
          />
          {rows.length > 1 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove service ${index + 1}`}
              onPress={() => setRows((current) => current.filter((_, at) => at !== index))}
              style={styles.remove}
            >
              <Text style={styles.secondaryText}>✕</Text>
            </Pressable>
          )}
        </View>
      ))}
      {rows.length < 8 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setRows((current) => [...current, { ...EMPTY_ROW }])}
          style={styles.addRow}
        >
          <Text style={styles.link}>Add a service</Text>
        </Pressable>
      )}

      {field("Anything else we should know? (optional)", note, setNote, {
        maxLength: 500,
        multiline: true,
        style: [styles.input, styles.note],
      })}
      <Text style={styles.hint}>Shop time zone: {timeZone} (from this device)</Text>
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: sending }}
        disabled={sending}
        onPress={() => void send()}
        style={[styles.primary, sending && styles.disabled]}
      >
        <Text style={styles.primaryText}>{sending ? "Sending..." : "Send application"}</Text>
      </Pressable>
    </>
  );
}

function createStyles(theme: Theme) {
  const scaled = (size: number) => size * theme.textScale;
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 20, paddingBottom: 60, gap: 10, maxWidth: 640, width: "100%" },
    back: { color: theme.accent, fontWeight: "800", fontSize: scaled(14), paddingVertical: 12 },
    title: { color: theme.text, fontSize: scaled(24), fontWeight: "800" },
    copy: { color: theme.secondaryText, fontSize: scaled(14), lineHeight: scaled(20) },
    card: { backgroundColor: theme.surface, borderRadius: 14, padding: 14, gap: 6 },
    cardTitle: { color: theme.text, fontSize: scaled(16), fontWeight: "800" },
    field: { gap: 4 },
    label: { color: theme.text, fontSize: scaled(14), fontWeight: "800", marginTop: 4 },
    hint: { color: theme.secondaryText, fontSize: scaled(12) },
    input: {
      minHeight: 46,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
      color: theme.text,
      fontSize: scaled(14),
      paddingHorizontal: 12,
    },
    note: { minHeight: 90, paddingTop: 10, textAlignVertical: "top" },
    serviceRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    serviceName: { flex: 1 },
    serviceSmall: { width: 64 },
    remove: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
    addRow: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
    link: { color: theme.accent, fontWeight: "800", fontSize: scaled(14) },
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
    secondary: {
      minHeight: 46,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryText: { color: theme.text, fontWeight: "800", fontSize: scaled(14) },
    disabled: { opacity: 0.5 },
  });
}
