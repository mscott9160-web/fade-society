import React from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { BarberReviews, ratingSummary } from "@/components/barber-reviews";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { useAppStore } from "@/state/app-store";

/** The signed-in barber's reviews, with Reply and Report on each. */
export default function MyReviewsScreen() {
  const router = useRouter();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const { currentUser, barbers } = useAppStore();
  const me = barbers.find((barber) => barber.id === currentUser?.id);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable accessibilityRole="button" onPress={() => router.replace("/profile")}>
          <Text style={styles.back}>Back to profile</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          Your reviews
        </Text>
        <Text style={styles.copy}>
          {me && ratingSummary(me.rating, me.reviewCount)
            ? `${ratingSummary(me.rating, me.reviewCount)}.`
            : "Clients can review a visit once you mark it completed."}{" "}
          Replies are public. You can&apos;t delete reviews, but you can report one for our team to
          check.
        </Text>
        {me ? (
          <BarberReviews barberId={me.id} barberName={me.name} manage />
        ) : (
          <Text style={styles.copy}>Only barbers have reviews.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  const scaled = (size: number) => size * theme.textScale;
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 20, paddingBottom: 60, gap: 10, maxWidth: 640, width: "100%" },
    back: { color: theme.accent, fontWeight: "800", fontSize: scaled(14), paddingVertical: 12 },
    title: { color: theme.text, fontSize: scaled(24), fontWeight: "800" },
    copy: { color: theme.secondaryText, fontSize: scaled(14), lineHeight: scaled(20) },
  });
}
