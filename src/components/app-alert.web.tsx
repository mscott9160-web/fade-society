import { useSyncExternalStore } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import {
  dismissAlert,
  getCurrentAlert,
  queueAlert,
  subscribeToAlerts,
} from "@/state/app-alert-state";

// react-native-web ships Alert.alert as a no-op, so web renders its own dialog.
export const showAlert = queueAlert;

export function AppAlertHost() {
  const alert = useSyncExternalStore(subscribeToAlerts, getCurrentAlert, () => null);
  if (!alert) return null;
  return (
    <Modal
      visible
      transparent
      aria-label={alert.title}
      onRequestClose={() => dismissAlert(alert.buttons.find((button) => button.style === "cancel"))}
    >
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <Text accessibilityRole="header" style={styles.title}>
            {alert.title}
          </Text>
          {alert.message ? <Text style={styles.message}>{alert.message}</Text> : null}
          <View style={styles.actions}>
            {alert.buttons.map((button) => (
              <Pressable
                key={button.text}
                accessibilityRole="button"
                onPress={() => dismissAlert(button)}
                style={[styles.button, button.style === "destructive" && styles.destructive]}
              >
                <Text
                  style={[
                    styles.buttonText,
                    button.style === "destructive" && styles.destructiveText,
                  ]}
                >
                  {button.text}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
    backgroundColor: "rgba(0,0,0,.42)",
  },
  dialog: {
    width: "100%",
    maxWidth: 420,
    padding: 20,
    borderRadius: 18,
    backgroundColor: "#FFF",
  },
  title: { color: "#171717", fontSize: 20, fontWeight: "800" },
  message: { color: "#736C62", lineHeight: 20, marginTop: 8 },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: 12,
    marginTop: 20,
  },
  button: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: "#F1EDE6",
  },
  buttonText: { color: "#171717", fontWeight: "800" },
  destructive: { backgroundColor: "#FDECEA" },
  destructiveText: { color: "#B93A2F" },
});
