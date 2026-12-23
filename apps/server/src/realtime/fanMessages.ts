import { PLACARDS, REACTIONS } from "@krikbuzz/shared";
import { z } from "zod";

const fanMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("wave"), placard: z.enum(PLACARDS) }),
  z.object({ type: z.literal("reaction"), reaction: z.enum(REACTIONS) }),
]);
export type FanMessage = z.infer<typeof fanMessage>;

/** Reads an untrusted message from a client. Null for anything but a wave or a reaction. */
export function readFanMessage(raw: string): FanMessage | null {
  try {
    return fanMessage.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}
