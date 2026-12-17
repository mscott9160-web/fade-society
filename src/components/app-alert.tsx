import { Alert } from "react-native";
import type { AppAlertButton } from "@/state/app-alert-state";

export function showAlert(title: string, message?: string, buttons?: AppAlertButton[]) {
  Alert.alert(title, message, buttons);
}

export function AppAlertHost() {
  return null;
}
