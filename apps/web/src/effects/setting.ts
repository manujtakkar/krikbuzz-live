import { Store } from "../lib/store";

const STORAGE_KEY = "krikbuzz.effects";

function readSaved(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** The "Match effects" setting, remembered on this device. */
export const effectsSetting = new Store<boolean>(readSaved());

export function chooseEffects(isOn: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, isOn ? "on" : "off");
  } catch {
    // Private browsing can block storage. The choice then lasts until the page closes.
  }
  effectsSetting.set(isOn);
}
