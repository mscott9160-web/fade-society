import React from "react";
import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

/** A barber's photo, or their initials on a gold circle when there is none. */
export function BarberAvatar({
  name,
  photoUrl,
  size,
  style,
}: {
  name: string;
  photoUrl?: string;
  size: number;
  style?: object;
}) {
  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (photoUrl)
    return (
      <Image
        source={{ uri: photoUrl }}
        accessibilityLabel={`Photo of ${name}`}
        contentFit="cover"
        transition={150}
        style={[circle, style]}
      />
    );
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return (
    <View style={[styles.fallback, circle, style]} accessible={false}>
      <Text style={[styles.initials, { fontSize: size * 0.36 }]}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: "#D9B778", alignItems: "center", justifyContent: "center" },
  initials: { color: "#171717", fontWeight: "800" },
});
