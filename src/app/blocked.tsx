import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { getErrorMessage } from "@/domain/error";
import { createSupabaseRepositories } from "@/data/repository-factory";
import type { BlockedPerson } from "@/data/supabase-safety-repository";
import { useAppStore } from "@/state/app-store";

export default function BlockedPeopleScreen() {
  const router = useRouter();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const { refreshMessages } = useAppStore();
  const [people, setPeople] = useState<BlockedPerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    createSupabaseRepositories()
      .safety.listBlocked()
      .then((list) => {
        if (active) setPeople(list);
      })
      .catch((cause: unknown) => {
        if (active) setError(getErrorMessage(cause, "Blocked people could not be loaded."));
      });
    return () => {
      active = false;
    };
  }, []);

  async function unblock(person: BlockedPerson) {
    setBusyId(person.userId);
    setError(null);
    try {
      await createSupabaseRepositories().safety.unblockUser(person.userId);
      setPeople((current) => current?.filter((item) => item.userId !== person.userId) ?? null);
      void refreshMessages().catch(() => undefined);
    } catch (cause) {
      setError(getErrorMessage(cause, `${person.displayName} could not be unblocked.`));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to settings"
          onPress={() => router.replace("/settings")}
        >
          <Text style={styles.back}>Back to settings</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          Blocked people
        </Text>
        <Text style={styles.copy}>
          People you block can&apos;t message you. Unblocking brings your conversation back.
        </Text>
        {error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}
        {people === null && !error && <Text style={styles.copy}>Loading...</Text>}
        {people?.length === 0 && <Text style={styles.copy}>You haven&apos;t blocked anyone.</Text>}
        {people?.map((person) => (
          <View key={person.userId} style={styles.row}>
            <Text style={styles.name}>{person.displayName}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Unblock ${person.displayName}`}
              accessibilityState={{ disabled: busyId !== null }}
              disabled={busyId !== null}
              onPress={() => void unblock(person)}
              style={styles.unblock}
            >
              <Text style={styles.unblockText}>
                {busyId === person.userId ? "Unblocking..." : "Unblock"}
              </Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  const scaled = (size: number) => size * theme.textScale;
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 20, gap: 10, maxWidth: 640, width: "100%" },
    back: { color: theme.accent, fontWeight: "800", fontSize: scaled(14), paddingVertical: 12 },
    title: { color: theme.text, fontSize: scaled(24), fontWeight: "800" },
    copy: { color: theme.secondaryText, fontSize: scaled(14), lineHeight: scaled(20) },
    error: { color: theme.statusColors.negative, fontSize: scaled(14) },
    row: {
      minHeight: 60,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderRadius: 12,
      backgroundColor: theme.surface,
      paddingHorizontal: 14,
    },
    name: { color: theme.text, fontWeight: "800", fontSize: scaled(15), flex: 1 },
    unblock: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
    unblockText: { color: theme.accent, fontWeight: "800", fontSize: scaled(14) },
  });
}
