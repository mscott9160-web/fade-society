import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useCustomerTheme } from "@/hooks/use-customer-theme";

export function starsLabel(rating: number) {
  return `${rating} out of 5 stars`;
}

/** Read-only stars, e.g. ★★★★☆. */
export function Stars({ rating, size = 14 }: { rating: number; size?: number }) {
  const theme = useCustomerTheme();
  const full = Math.round(rating);
  return (
    <Text
      accessibilityLabel={starsLabel(rating)}
      style={{ color: theme.accent, fontSize: size * theme.textScale, letterSpacing: 1 }}
    >
      {"★".repeat(full)}
      <Text style={{ color: theme.secondaryText }}>{"☆".repeat(5 - full)}</Text>
    </Text>
  );
}

/** Five large stars to choose a rating. */
export function StarPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (rating: number) => void;
}) {
  const theme = useCustomerTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Rating" style={styles.row}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Pressable
          key={star}
          accessibilityRole="radio"
          accessibilityLabel={star === 1 ? "1 star" : `${star} stars`}
          accessibilityState={{ checked: value === star }}
          onPress={() => onChange(star)}
          style={styles.star}
        >
          <Text
            style={{
              color: star <= value ? theme.accent : theme.secondaryText,
              fontSize: 34 * theme.textScale,
            }}
          >
            {star <= value ? "★" : "☆"}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 4 },
  star: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
});
