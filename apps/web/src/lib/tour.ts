import { Store } from "./store";

const STORAGE_KEY = "krikbuzz.tour";

/**
 * The tour comes by itself once, to somebody who opens the plain address. A link to one tab, as fans of a
 * room have it, goes straight there. `/?tour` always shows it.
 */
function comesByItself(): boolean {
  const { pathname, search } = location;
  const asked = new URLSearchParams(search);
  if (asked.has("tour")) return true;
  if (pathname !== "/" || asked.has("tab")) return false;
  // Its pictures come over the network, and a page without one has something else to say.
  if (!navigator.onLine) return false;
  try {
    return localStorage.getItem(STORAGE_KEY) === null;
  } catch {
    // Without storage it would come back at every visit.
    return false;
  }
}

/** Whether the tour is open. */
export const tourStore = new Store<boolean>(comesByItself());

export function closeTour(): void {
  tourStore.set(false);
  try {
    localStorage.setItem(STORAGE_KEY, "seen");
  } catch {
    // Private browsing can block storage. Then it did not come by itself either.
  }
}
