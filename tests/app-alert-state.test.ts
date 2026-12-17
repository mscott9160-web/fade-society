import { describe, expect, it, vi } from "vitest";
import {
  dismissAlert,
  getCurrentAlert,
  queueAlert,
  subscribeToAlerts,
} from "../src/state/app-alert-state";

describe("app alert state", () => {
  it("shows alerts in order and runs only the chosen action", () => {
    const cancel = vi.fn();
    const keep = vi.fn();
    const listener = vi.fn();
    const unsubscribe = subscribeToAlerts(listener);
    queueAlert("Cancel appointment?", "Sure?", [
      { text: "Keep", style: "cancel", onPress: keep },
      { text: "Cancel appointment", style: "destructive", onPress: cancel },
    ]);
    queueAlert("Second");
    expect(getCurrentAlert()?.title).toBe("Cancel appointment?");
    dismissAlert(getCurrentAlert()?.buttons[1]);
    expect(cancel).toHaveBeenCalledOnce();
    expect(keep).not.toHaveBeenCalled();
    expect(getCurrentAlert()?.title).toBe("Second");
    expect(getCurrentAlert()?.buttons).toEqual([{ text: "OK" }]);
    dismissAlert();
    expect(getCurrentAlert()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(4);
    unsubscribe();
  });
});
