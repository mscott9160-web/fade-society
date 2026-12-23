import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Platform } from "react-native";
import { customerTabs } from "./customer-tabs";
import { useCustomerTheme } from "@/hooks/use-customer-theme";
import { useAppStore } from "@/state/app-store";

export default function AppTabs() {
  const theme = useCustomerTheme();
  const { role } = useAppStore();
  const providerMode = role === "barber" || role === "owner" || role === "admin";
  const visibleTabs = providerMode
    ? [
        { href: "/today" as const, label: "Today", icon: "briefcase-outline" as const },
        { href: "/messages" as const, label: "Messages", icon: "chatbubble-outline" as const },
        { href: "/profile" as const, label: "Profile", icon: "person-outline" as const },
      ]
    : customerTabs.map((tab) => ({
        ...tab,
        icon:
          tab.href === "/"
            ? ("home-outline" as const)
            : tab.href === "/find"
              ? ("search-outline" as const)
              : tab.href === "/bookings"
                ? ("calendar-outline" as const)
                : tab.href === "/messages"
                  ? ("chatbubble-outline" as const)
                  : ("person-outline" as const),
      }));
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.text,
        tabBarInactiveTintColor: theme.secondaryText,
        tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.border },
      }}
    >
      {visibleTabs.map((tab, index) => (
        <Tabs.Screen
          key={tab.href}
          name={tab.href === "/" ? "index" : tab.href.slice(1)}
          options={{
            title: tab.label,
            href: tab.href,
            // The iOS default counts hidden screens, so VoiceOver would say "1 of 13".
            tabBarAccessibilityLabel:
              Platform.OS === "ios"
                ? `${tab.label}, tab, ${index + 1} of ${visibleTabs.length}`
                : undefined,
            tabBarIcon: ({ color, size }) => <Ionicons name={tab.icon} color={color} size={size} />,
          }}
        />
      ))}
      <Tabs.Screen name="availability" options={{ href: null }} />
      <Tabs.Screen name="weekly-hours" options={{ href: null }} />
      <Tabs.Screen name="delete-account" options={{ href: null }} />
      <Tabs.Screen name="privacy" options={{ href: null }} />
      <Tabs.Screen name="terms" options={{ href: null }} />
      <Tabs.Screen name="b/[handle]" options={{ href: null }} />
      <Tabs.Screen name="report" options={{ href: null }} />
      <Tabs.Screen name="blocked" options={{ href: null }} />
      <Tabs.Screen name="review" options={{ href: null }} />
      <Tabs.Screen name="my-reviews" options={{ href: null }} />
      <Tabs.Screen name="apply" options={{ href: null }} />
      {(["today", "index", "find", "bookings", "messages", "profile"] as const)
        .filter(
          (name) =>
            !visibleTabs.some((tab) => (tab.href === "/" ? "index" : tab.href.slice(1)) === name),
        )
        .map((name) => (
          <Tabs.Screen key={name} name={name} options={{ href: null }} />
        ))}
      <Tabs.Screen name="explore" options={{ href: null }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
      <Tabs.Screen name="book" options={{ href: null }} />
      <Tabs.Screen name="booking/[id]" options={{ href: null }} />
      <Tabs.Screen name="confirmation/[id]" options={{ href: null }} />
      <Tabs.Screen name="messages/[id]" options={{ href: null }} />
    </Tabs>
  );
}
