import type { User } from "@krikbuzz/shared";
import { Store } from "./store";

export interface Session {
  token: string;
  user: User;
}

const STORAGE_KEY = "krikbuzz.session";

function readSaved(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Session | null;
  } catch {
    return null;
  }
}

export const sessionStore = new Store<Session | null>(readSaved());

export function saveSession(session: Session | null): void {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing can block storage. The session then lasts until the page closes.
  }
  sessionStore.set(session);
}

/** Why the login dialog is open, or null when it is closed. */
export const loginPrompt = new Store<string | null>(null);

/** True when logged in. Otherwise opens the login dialog and returns false. */
export function requireLogin(reason: string): boolean {
  if (sessionStore.get()) return true;
  loginPrompt.set(reason);
  return false;
}
