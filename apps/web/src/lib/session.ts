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

/** A guest has a name and a token on this device, and never saw a login. */
export const isGuest = ({ user }: Session): boolean => user.email.endsWith("@guest.invalid");
