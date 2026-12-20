import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { getDataMode } from "@/data/supabase-client";
import { barbers as localBarbers, studios as localStudios } from "@/domain/catalog";
import { BarberCard } from "@/components/barber-card";
import { useAppStore } from "@/state/app-store";
import { useCustomerTheme } from "@/hooks/use-customer-theme";

export default function HomeScreen() {
  const router = useRouter();
  const { barbers, studios, catalogLoading, catalogError, refreshCatalog, role } = useAppStore();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const live = getDataMode() === "supabase";
  const visibleBarbers = live ? barbers : localBarbers;
  const visibleStudios = live ? studios : localStudios;
  // This page is for clients. Barbers, owners and admins start at their schedule.
  if (role !== "customer") return <Redirect href="/today" />;
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.eyebrow, { color: theme.accent, fontSize: 13 * theme.textScale }]}>
          Fade Society
        </Text>
        <Text style={[styles.title, { color: theme.text, fontSize: 34 * theme.textScale }]}>
          Book your next cut.
        </Text>
        <Text
          style={[styles.subtitle, { color: theme.secondaryText, fontSize: 16 * theme.textScale }]}
        >
          Choose a barber to open their profile and start booking.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open Find"
          accessibilityHint="Opens barber search"
          onPress={() => router.push("/find")}
          style={[styles.exploreButton, { backgroundColor: theme.inverseSurface }]}
        >
          <Text
            style={[
              styles.exploreText,
              { color: theme.inverseText, fontSize: 14 * theme.textScale },
            ]}
          >
            Browse all barbers
          </Text>
        </Pressable>
        {catalogLoading ? (
          <Text style={[styles.subtitle, { color: theme.secondaryText }]}>Loading barbers...</Text>
        ) : catalogError ? (
          <View>
            <Text
              accessibilityRole="alert"
              style={[styles.subtitle, { color: theme.secondaryText }]}
            >
              Barbers could not be loaded
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Reloads the barber list"
              onPress={() => void refreshCatalog()}
            >
              <Text style={[styles.bookText, { color: theme.accent }]}>Try again</Text>
            </Pressable>
          </View>
        ) : visibleBarbers.length === 0 ? (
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
    eyebrow: {
      color: theme.accent,
      fontWeight: "800",
      textTransform: "uppercase",
      letterSpacing: 1,
      marginTop: 0,
      fontSize: 14 * theme.textScale,
    },
    title: { color: theme.text, fontSize: 34 * theme.textScale, fontWeight: "800", marginTop: 4 },
    subtitle: {
      color: theme.secondaryText,
      fontSize: 16 * theme.textScale,
      lineHeight: 23 * theme.textScale,
      marginTop: 2,
    },
    exploreButton: {
      minHeight: 48,
      marginTop: 8,
      borderRadius: 12,
      backgroundColor: theme.inverseSurface,
      alignItems: "center",
      justifyContent: "center",
    },
    exploreText: { color: theme.inverseText, fontWeight: "800", fontSize: 14 * theme.textScale },
    list: { gap: 10, marginTop: 8 },
    bookText: { color: theme.accent, fontWeight: "800", fontSize: 14 * theme.textScale },
  });
}
