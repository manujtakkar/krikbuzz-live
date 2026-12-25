import type { Room } from "@krikbuzz/shared";
import { Store } from "./store";

export interface RoomRoute {
  /** Null on the page where a room is opened or a code is typed. */
  code: string | null;
  isScreen: boolean;
}

/** /room, /room/K7QXM and /room/K7QXM/screen. Null when the address belongs to something else. */
export function roomAt(path: string): RoomRoute | null {
  const [, page, code, screen, ...rest] = path.replace(/(.)\/$/, "$1").split("/");
  if (page !== "room" || rest.length > 0) return null;
  if (code !== undefined && !/^[A-Za-z0-9]{1,12}$/.test(code)) return null;
  if (screen !== undefined && screen !== "screen") return null;
  return { code: code?.toUpperCase() ?? null, isScreen: screen !== undefined };
}

export type MyRoom = Pick<Room, "code" | "matchId">;
const STORAGE_KEY = "krikbuzz.room";

function readSaved(): MyRoom | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as MyRoom | null;
  } catch {
    return null;
  }
}

/** The room this fan plays in, remembered on this device. */
export const roomStore = new Store<MyRoom | null>(readSaved());

export function saveRoom(room: MyRoom | null): void {
  try {
    if (room) localStorage.setItem(STORAGE_KEY, JSON.stringify({ code: room.code, matchId: room.matchId }));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing can block storage. The room then lasts until the page closes.
  }
  roomStore.set(room);
}
