import React, { useState } from "react";
import { Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { useAppStore } from "@/state/app-store";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { bookingLinkUrl, checkHandle, normalizeHandle } from "@/domain/booking-link";
import { getErrorMessage } from "@/domain/error";

/** Shows a barber their personal booking link, to copy or share, and lets them rename it. */
export function BookingLinkCard({ handle }: { handle: string }) {
  const theme = useCustomerTheme();
  const styles = createStyles(theme.textScale);
  const { setMyBookingHandle } = useAppStore();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(handle);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const url = bookingLinkUrl(handle);
  const draftProblem = editing ? checkHandle(draft) : null;

  async function share() {
    setNotice(null);
    try {
      if (Platform.OS === "web") {
        await navigator.clipboard.writeText(url);
        setNotice({ text: "Link copied. Paste it into a text, your bio or a post." });
      } else {
        await Share.share({ message: `Book your next cut with me: ${url}` });
      }
    } catch {
      setNotice({ text: `Couldn't copy it. Your link is ${url}`, error: true });
    }
  }

  async function save() {
    if (draftProblem) return;
    setSaving(true);
    setNotice(null);
    try {
      const saved = await setMyBookingHandle(normalizeHandle(draft));
      setDraft(saved);
      setEditing(false);
      setNotice({ text: "Link name saved. Your old link no longer works." });
    } catch (error: unknown) {
      setNotice({ text: getErrorMessage(error, "Your link name was not saved."), error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <Text style={[styles.title, { color: theme.text }]}>Your booking link</Text>
      <Text style={[styles.copy, { color: theme.secondaryText }]}>
        Share it with your clients. It opens booking with you.
      </Text>
      <Text
        selectable
        accessibilityLabel={`Your booking link: ${url}`}
        style={[styles.url, { color: theme.text, borderColor: theme.border }]}
      >
        {url}
      </Text>
      {editing ? (
        <>
          <Text style={[styles.label, { color: theme.text }]} nativeID="handle-label">
            Link name
          </Text>
          <TextInput
            accessibilityLabel="Link name"
            accessibilityLabelledBy="handle-label"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!saving}
            onChangeText={setDraft}
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            value={draft}
          />
          {draftProblem && draft.length > 0 && (
            <Text style={[styles.hint, { color: theme.statusColors.negative }]}>
              {draftProblem}
            </Text>
          )}
          <Text style={[styles.hint, { color: theme.secondaryText }]}>
            Your old link stops working when you change it.
          </Text>
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: Boolean(draftProblem) || saving, busy: saving }}
              disabled={Boolean(draftProblem) || saving}
              onPress={() => {
                void save();
              }}
              style={[
                styles.button,
                { backgroundColor: theme.inverseSurface },
                (draftProblem || saving) && styles.disabled,
              ]}
            >
              <Text style={[styles.buttonText, { color: theme.inverseText }]}>
                {saving ? "Saving..." : "Save link name"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => {
                setDraft(handle);
                setEditing(false);
                setNotice(null);
              }}
              style={[styles.button, { borderColor: theme.border, borderWidth: 1 }]}
            >
              <Text style={[styles.buttonText, { color: theme.text }]}>Cancel</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void share();
            }}
            style={[styles.button, { backgroundColor: theme.inverseSurface }]}
          >
            <Text style={[styles.buttonText, { color: theme.inverseText }]}>
              {Platform.OS === "web" ? "Copy link" : "Share link"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setDraft(handle);
              setEditing(true);
              setNotice(null);
            }}
            style={[styles.button, { borderColor: theme.border, borderWidth: 1 }]}
          >
            <Text style={[styles.buttonText, { color: theme.text }]}>Change link name</Text>
          </Pressable>
        </View>
      )}
      {notice && (
        <Text
          accessibilityRole={notice.error ? "alert" : undefined}
          accessibilityLiveRegion="polite"
          style={[
            styles.hint,
            { color: notice.error ? theme.statusColors.negative : theme.secondaryText },
          ]}
        >
          {notice.text}
        </Text>
      )}
    </View>
  );
}

function createStyles(scale: number) {
  return StyleSheet.create({
    card: { borderRadius: 18, gap: 8, marginTop: 16, padding: 18 },
    title: { fontSize: 17 * scale, fontWeight: "800" },
    copy: { fontSize: 14 * scale, lineHeight: 20 * scale },
    url: { borderRadius: 9, borderWidth: 1, fontSize: 15 * scale, fontWeight: "700", padding: 12 },
    label: { fontSize: 14 * scale, fontWeight: "800", marginTop: 4 },
    input: {
      borderRadius: 9,
      borderWidth: 1,
      fontSize: 16 * scale,
      minHeight: 46,
      paddingHorizontal: 12,
    },
    hint: { fontSize: 13 * scale, lineHeight: 18 * scale },
    row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
    button: {
      alignItems: "center",
      borderRadius: 10,
      flexGrow: 1,
      justifyContent: "center",
      minHeight: 44,
      paddingHorizontal: 14,
    },
    buttonText: { fontWeight: "800" },
    disabled: { opacity: 0.45 },
  });
}
