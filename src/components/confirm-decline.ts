import { showAlert } from "@/components/app-alert";

/** Asks what should happen to the time before a request is declined. */
export function confirmDecline(when: string, onDecline: (keepTimeOpen: boolean) => void) {
  showAlert(
    "Decline this request?",
    `Should ${when} stay open for other clients? You can reopen a closed time later from Manage availability.`,
    [
      { text: "Cancel", style: "cancel" },
      { text: "Keep time open", onPress: () => onDecline(true) },
      { text: "Close time", onPress: () => onDecline(false) },
    ],
  );
}
