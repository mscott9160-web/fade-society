import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { legalDocuments } from "@/legal/documents";
import { LEGAL_STATUS } from "@/legal/status";
import type { LegalBlock } from "@/legal/types";

type Theme = ReturnType<typeof useCustomerTheme>;

/** Text with **bold** parts; [decisions still to make] stand out while the documents are drafts. */
function Inline({ text, style, theme }: { text: string; style: object; theme: Theme }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\](?:\([^)]*\))?)/g).filter(Boolean);
  return (
    <Text style={style}>
      {parts.map((part, n) => {
        if (part.startsWith("**"))
          return (
            <Text key={n} style={{ fontWeight: "800" }}>
              {part.slice(2, -2)}
            </Text>
          );
        const link = /^\[([^\]]+)\]\([^)]*\)$/.exec(part);
        if (link) return <Text key={n}>{link[1]}</Text>;
        if (part.startsWith("["))
          return (
            <Text key={n} style={{ color: theme.accent, fontWeight: "700" }}>
              {part}
            </Text>
          );
        return <Text key={n}>{part}</Text>;
      })}
    </Text>
  );
}

function Block({ block, theme, styles }: { block: LegalBlock; theme: Theme; styles: Styles }) {
  if (block.kind === "h1")
    return (
      <Text accessibilityRole="header" style={styles.h1}>
        {block.text}
      </Text>
    );
  if (block.kind === "h2" || block.kind === "h3")
    return (
      <Inline text={block.text} style={block.kind === "h2" ? styles.h2 : styles.h3} theme={theme} />
    );
  if (block.kind === "item")
    return (
      <View style={[styles.item, { marginLeft: 6 + block.depth * 18 }]}>
        <Text style={styles.body}>{block.depth ? "◦" : "•"}</Text>
        <Inline text={block.text} style={[styles.body, styles.itemText]} theme={theme} />
      </View>
    );
  if (block.kind === "row")
    return (
      <View style={[styles.row, block.header && styles.headerRow]}>
        {block.cells.map((cell, n) => (
          <Inline
            key={n}
            text={cell}
            style={[styles.cell, block.header && { fontWeight: "800" }]}
            theme={theme}
          />
        ))}
      </View>
    );
  return <Inline text={block.text} style={styles.body} theme={theme} />;
}

/** The privacy policy or terms, from docs/legal. Works signed in or out. */
export function LegalDocument({
  name,
  onBack,
}: {
  name: "privacy" | "terms";
  onBack?: () => void;
}) {
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        {onBack && (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack}>
            <Text style={styles.back}>Back</Text>
          </Pressable>
        )}
        {LEGAL_STATUS === "draft" && (
          <View style={styles.draft} accessibilityRole="alert">
            <Text style={styles.draftText}>
              Draft, not yet in effect. Parts in [brackets] are still being decided.
            </Text>
          </View>
        )}
        {legalDocuments[name].map((block, n, blocks) => (
          <View
            key={n}
            // Space after a table, before the text that follows it.
            style={blocks[n - 1]?.kind === "row" && block.kind !== "row" && styles.afterTable}
          >
            <Block block={block} theme={theme} styles={styles} />
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

type Styles = ReturnType<typeof createStyles>;

function createStyles(theme: Theme) {
  const scaled = (size: number) => size * theme.textScale;
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: {
      padding: 18,
      paddingBottom: 48,
      maxWidth: 720,
      width: "100%",
      alignSelf: "center",
    },
    back: { color: theme.accent, fontWeight: "800", fontSize: scaled(15), marginBottom: 16 },
    draft: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.accent,
      padding: 12,
      marginBottom: 16,
    },
    draftText: {
      color: theme.text,
      fontWeight: "700",
      fontSize: scaled(14),
      lineHeight: scaled(20),
    },
    h1: { color: theme.text, fontSize: scaled(28), fontWeight: "800", marginBottom: 12 },
    h2: {
      color: theme.text,
      fontSize: scaled(20),
      fontWeight: "800",
      marginTop: 22,
      marginBottom: 8,
    },
    h3: {
      color: theme.text,
      fontSize: scaled(17),
      fontWeight: "800",
      marginTop: 16,
      marginBottom: 6,
    },
    body: { color: theme.text, fontSize: scaled(15), lineHeight: scaled(23), marginBottom: 10 },
    item: { flexDirection: "row", gap: 8 },
    itemText: { flex: 1, marginBottom: 6 },
    row: {
      flexDirection: "row",
      gap: 10,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    headerRow: { borderBottomWidth: 1 },
    afterTable: { marginTop: 14 },
    cell: { flex: 1, color: theme.text, fontSize: scaled(13), lineHeight: scaled(19) },
  });
}
