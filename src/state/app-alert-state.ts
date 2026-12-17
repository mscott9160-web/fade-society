export type AppAlertButton = {
  text: string;
  style?: "default" | "cancel" | "destructive";
  onPress?: () => void;
};

export type AppAlert = { title: string; message?: string; buttons: AppAlertButton[] };

let queue: AppAlert[] = [];
const listeners = new Set<() => void>();

function setQueue(next: AppAlert[]) {
  queue = next;
  listeners.forEach((listener) => listener());
}

export function subscribeToAlerts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getCurrentAlert(): AppAlert | null {
  return queue[0] ?? null;
}

export function queueAlert(title: string, message?: string, buttons?: AppAlertButton[]) {
  setQueue([...queue, { title, message, buttons: buttons?.length ? buttons : [{ text: "OK" }] }]);
}

export function dismissAlert(button?: AppAlertButton) {
  setQueue(queue.slice(1));
  button?.onPress?.();
}
