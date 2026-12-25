import React, { useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { createSupabasePhotoRepository } from "@/data/supabase-photo-repository";
import { getErrorMessage } from "@/domain/error";
import { useAppStore } from "@/state/app-store";

const photos = createSupabasePhotoRepository();

/** Add, change or remove the signed-in barber's profile photo. Shown on the dark profile card. */
export function BarberPhotoButtons({
  barberId,
  hasPhoto,
}: {
  barberId: string;
  hasPhoto: boolean;
}) {
  const { refreshCatalog } = useAppStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refreshCatalog();
    } catch (cause: unknown) {
      setError(getErrorMessage(cause, "That didn't work. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function choose() {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (picked.canceled || !picked.assets[0]) return;
    const [asset] = picked.assets;
    await run(() => photos.upload(barberId, { uri: asset.uri, mimeType: asset.mimeType }));
  }

  return (
    <View style={styles.wrap}>
      {busy ? (
        <ActivityIndicator accessibilityLabel="Saving photo" color="#D9B778" />
      ) : (
        <View style={styles.row}>
          <Pressable accessibilityRole="button" onPress={() => void choose()} style={styles.button}>
            <Text style={styles.text}>{hasPhoto ? "Change photo" : "Add a photo"}</Text>
          </Pressable>
          {hasPhoto && (
            <Pressable
              accessibilityRole="button"
              onPress={() => void run(() => photos.remove(barberId))}
              style={styles.button}
            >
              <Text style={styles.text}>Remove</Text>
            </Pressable>
          )}
        </View>
      )}
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", marginBottom: 10 },
  row: { flexDirection: "row", gap: 16 },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
  text: { color: "#D9B778", fontWeight: "800", textDecorationLine: "underline" },
  error: { color: "#F2B8B5", marginTop: 4, textAlign: "center", maxWidth: 300 },
});
