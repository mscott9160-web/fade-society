import { NavigationBar } from "expo-navigation-bar";
import { StatusBar } from "expo-status-bar";

/**
 * Matches the phone's own top and bottom bars to the app's theme, not the phone's.
 * Both styles name the icon color. (expo-navigation-bar's type comments say the bar color, but
 * its native code treats "dark" as dark buttons on a light bar.)
 */
export function SystemBars({ dark }: { dark: boolean }) {
  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <NavigationBar style={dark ? "light" : "dark"} />
    </>
  );
}
