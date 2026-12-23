import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Barber, Studio } from "@/domain/models";
import { BarberAvatar } from "@/components/barber-avatar";
import { useCustomerTheme } from "@/hooks/use-customer-theme";

type BarberCardProps = {
  barber: Barber;
  studio?: Studio;
  onPress: () => void;
  /** An extra line, such as the next open time. */
  note?: string;
};

export function BarberCard({ barber, studio, onPress, note }: BarberCardProps) {
  const theme = useCustomerTheme();
  const detail = [
    barber.specialty,
    barber.reviewCount === undefined
      ? barber.rating > 0 && `${barber.rating} stars`
      : barber.reviewCount > 0 &&
        `${barber.rating.toFixed(1)} stars (${barber.reviewCount} ${barber.reviewCount === 1 ? "review" : "reviews"})`,
  ];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${barber.name} profile at ${studio?.name ?? "studio unavailable"}`}
      accessibilityHint="Opens this barber profile and booking options"
      onPress={onPress}
      style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
    >
      <BarberAvatar name={barber.name} photoUrl={barber.photoUrl} size={52} />
      <View style={styles.content}>
        <Text style={[styles.name, { color: theme.text, fontSize: 17 * theme.textScale }]}>
          {barber.name}
        </Text>
        <Text
          style={[styles.studio, { color: theme.secondaryText, fontSize: 14 * theme.textScale }]}
        >
          {studio?.name ?? "Studio unavailable"}
        </Text>
        <Text
          style={[styles.detail, { color: theme.secondaryText, fontSize: 12 * theme.textScale }]}
        >
          {detail.filter(Boolean).join(" • ")}
        </Text>
        {note ? (
          <Text style={[styles.detail, { color: theme.text, fontSize: 12 * theme.textScale }]}>
            {note}
          </Text>
        ) : null}
      </View>
      <Text
        numberOfLines={2}
        style={[styles.action, { color: theme.accent, fontSize: 14 * theme.textScale }]}
      >
        View & book
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 84,
    borderRadius: 14,
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#E9DED0",
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  content: { flex: 1, minWidth: 0 },
  name: { color: "#171717", fontSize: 17, fontWeight: "800" },
  studio: { color: "#736C62", marginTop: 4 },
  detail: { color: "#736C62", marginTop: 4, fontSize: 12 },
  action: {
    color: "#8A6A3A",
    fontWeight: "800",
    flexShrink: 1,
    marginLeft: 12,
    textAlign: "right",
  },
});
