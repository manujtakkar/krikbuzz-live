import { api } from "./api";

export type AlertState = "unavailable" | "off" | "on" | "blocked";

let publicKey: string | null = null;

export async function getAlertState(): Promise<AlertState> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unavailable";
  }
  try {
    publicKey = (await api.pushConfig()).publicKey;
    if (!publicKey) return "unavailable";
    if (Notification.permission === "denied") return "blocked";
    const registration = await navigator.serviceWorker.getRegistration();
    return (await registration?.pushManager.getSubscription()) ? "on" : "off";
  } catch {
    return "unavailable";
  }
}

export async function turnAlertsOn(): Promise<AlertState> {
  if ((await Notification.requestPermission()) !== "granted") {
    return Notification.permission === "denied" ? "blocked" : "off";
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKey,
    });
    await api.pushSubscribe(subscription.toJSON());
    return "on";
  } catch {
    return "off";
  }
}

export async function turnAlertsOff(): Promise<AlertState> {
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await api.pushUnsubscribe(subscription.endpoint).catch(() => {});
    await subscription.unsubscribe();
  }
  return "off";
}
