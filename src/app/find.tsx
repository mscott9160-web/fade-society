import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { getDataMode } from "@/data/supabase-client";
import { barbers as localBarbers, studios as localStudios } from "@/domain/catalog";
import { useAppStore } from "@/state/app-store";
import { BarberCard } from "@/components/barber-card";
import { useCustomerTheme } from "@/hooks/use-customer-theme";

export default function FindScreen() {
  const router = useRouter();
  const { barbers, studios, catalogLoading, catalogError, refreshCatalog } = useAppStore();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const live = getDataMode() === "supabase";
  const visibleBarbers = live ? barbers : localBarbers;
  const visibleStudios = live ? studios : localStudios;
  if (catalogLoading)
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.empty}>
          <Text style={[styles.title, { color: theme.text, fontSize: 32 * theme.textScale }]}>
            Loading barbers...
          </Text>
        </View>
      </SafeAreaView>
    );
  if (catalogError)
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.empty}>
          <Text
            accessibilityRole="alert"
            style={[styles.title, { color: theme.text, fontSize: 32 * theme.textScale }]}
          >
            Barbers could not be loaded
          </Text>
          <Text
            style={[
              styles.subtitle,
              { color: theme.secondaryText, fontSize: 15 * theme.textScale },
            ]}
          >
            {catalogError}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Reloads the barber list"
            onPress={() => void refreshCatalog()}
            style={[
              styles.barberButton,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text
              style={[styles.bookText, { color: theme.accent, fontSize: 14 * theme.textScale }]}
            >
              Try again
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: theme.text, fontSize: 32 * theme.textScale }]}>
          Find a barber
        </Text>
        <Text
          style={[styles.subtitle, { color: theme.secondaryText, fontSize: 15 * theme.textScale }]}
        >
          Tap any barber to open the booking flow.
        </Text>
        {visibleBarbers.length === 0 ? (
          <Text style={[styles.subtitle, { color: theme.secondaryText }]}>
            No barbers are available right now.
          </Text>
        ) : (
          <View style={styles.list}>
            {visibleBarbers.map((barber) => (
              <BarberCard
                key={barber.id}
                barber={barber}
                studio={visibleStudios.find((item) => item.id === barber.studioId)}
                onPress={() => router.push({ pathname: "/book", params: { barberId: barber.id } })}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 20, paddingTop: 4, paddingBottom: 110 },
    empty: { padding: 20 },
    title: { color: theme.text, fontSize: 32 * theme.textScale, fontWeight: "800", marginTop: 0 },
    subtitle: { color: theme.secondaryText, marginTop: 2, fontSize: 15 * theme.textScale },
    list: { gap: 10, marginTop: 8 },
    barberButton: {
      minHeight: 84,
      borderRadius: 14,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 16,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    barberName: { color: theme.text, fontSize: 17 * theme.textScale, fontWeight: "800" },
    barberMeta: { color: theme.secondaryText, marginTop: 4, fontSize: 14 * theme.textScale },
    barberDetail: { color: theme.secondaryText, marginTop: 4, fontSize: 12 * theme.textScale },
    bookText: { color: theme.accent, fontWeight: "800", fontSize: 14 * theme.textScale },
  });
}
