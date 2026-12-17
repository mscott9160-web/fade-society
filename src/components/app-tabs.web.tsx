import { Link, Slot, usePathname } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { customerTabs } from "./customer-tabs";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { useAppStore } from "@/state/app-store";
import { MaxContentWidth } from "@/constants/theme";
import stylesWeb from "./app-tabs.web.module.css";

// Web has no native tab bar, so this renders any matched route via Slot
// instead of a separate isolated tab navigator that could swallow pushes.
export default function AppTabs() {
  const pathname = usePathname();
  const customerTheme = useCustomerTheme();
  const { role } = useAppStore();
  const providerMode = role === "barber" || role === "owner" || role === "admin";
  const tabs = providerMode
    ? ([
        { href: "/today" as const, label: "Today" },
        { href: "/messages" as const, label: "Messages" },
        { href: "/profile" as const, label: "Profile" },
      ] as const)
    : customerTabs;

  return (
    <View style={styles.root}>
      <View style={styles.content}>
        <View style={styles.column}>
          <Slot />
        </View>
      </View>
      <SafeAreaView
        edges={["bottom"]}
        style={[
          styles.tabBar,
          { backgroundColor: customerTheme.surface, borderTopColor: customerTheme.border },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabRow}
        >
          {tabs.map((tab) => {
            const active = tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
            return (
              <Link key={tab.href} href={tab.href} asChild>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tab.label}
                  accessibilityState={{ selected: active }}
                  className={stylesWeb.tabButton}
                  style={styles.tabButton}
                >
                  <Text
                    style={[
                      styles.tabText,
                      {
                        color: customerTheme.secondaryText,
                        fontSize: 14 * customerTheme.textScale,
                      },
                      active && { color: customerTheme.text, fontWeight: "800" },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              </Link>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles: any = StyleSheet.create({
  root: { flex: 1, minHeight: "100vh" as any, position: "relative" },
  content: { flex: 1, minHeight: 0, paddingBottom: 72 },
  column: { flex: 1, width: "100%", maxWidth: MaxContentWidth, alignSelf: "center" },
  tabBar: { position: "absolute", left: 0, right: 0, bottom: 0, borderTopWidth: 1 },
  tabRow: {
    flexGrow: 1,
    width: "100%",
    maxWidth: MaxContentWidth,
    marginHorizontal: "auto",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  tabButton: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center" },
  tabText: { color: "#736C62", fontWeight: "700" },
});
