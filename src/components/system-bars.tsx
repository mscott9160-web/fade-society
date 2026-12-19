import { NavigationBar } from "expo-navigation-bar";
import { StatusBar } from "expo-status-bar";

/** Matches the phone's own top and bottom bars to the app's theme, not the phone's. */
export function SystemBars({ dark }: { dark: boolean }) {
  return (
    <>
      {/* The two libraries name styles in opposite ways: icon color here, bar color below. */}
      <StatusBar style={dark ? "light" : "dark"} />
      <NavigationBar style={dark ? "dark" : "light"} />
    </>
  );
}
