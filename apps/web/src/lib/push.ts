import { DEMO_MATCH } from "@krikbuzz/shared";
import { api } from "./api";
import { MATCH } from "./currentMatch";

export type AlertState = "unavailable" | "off" | "on" | "blocked";

/**
 * The matches with alerts on this device. A browser has one subscription for the whole site, so it cannot
 * say for which matches it is. In the first version there was only the demo match and no such list.
 */
const STORAGE_KEY = "krikbuzz.alerts";
const readMatches = () =>
  JSON.parse(localStorage.getItem(STORAGE_KEY) ?? JSON.stringify([DEMO_MATCH.id])) as string[];
const saveMatches = (ids: string[]) => localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
const otherMatches = () => readMatches().filter((id) => id !== MATCH.id);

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
    const subscription = await registration?.pushManager.getSubscription();
    return subscription && readMatches().includes(MATCH.id) ? "on" : "off";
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
    const isFirst = (await registration.pushManager.getSubscription()) === null;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKey,
    });
    await api.pushSubscribe(subscription.toJSON());
    saveMatches([...(isFirst ? [] : otherMatches()), MATCH.id]);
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
    if (otherMatches().length === 0) await subscription.unsubscribe();
  }
  saveMatches(otherMatches());
  return "off";
}
