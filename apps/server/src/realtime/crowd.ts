import { PLACARDS, type CrowdMessage, type Placard, type Waves } from "@krikbuzz/shared";
import { z } from "zod";

/** An instance with fans speaks up at least this often, so the others know that it is still there. */
const HEARTBEAT_MS = 5_000;
/** An instance that has been silent for this long has stopped, and its fans no longer count. */
const EXPIRES_MS = 12_000;

/** The crowd on one instance. It travels on the bus, and fans never see it in this form. */
export interface CrowdPart {
  type: "crowd_part";
  matchId: string;
  instanceId: string;
  watching: number;
  waves: Waves;
}

/**
 * Counts fans and placards over all instances. Waves are added up and sent together once a second,
 * so a wild crowd costs no more messages than a quiet one.
 */
export class Crowd {
  private waves: Waves = {};
  private lastPart = { watching: 0, at: 0 };
  private readonly parts = new Map<string, { watching: number; at: number }>();
  /** The last thing fans were told. A new fan gets it on arrival. */
  latest: CrowdMessage | null = null;

  constructor(
    private readonly matchId: string,
    private readonly instanceId: string,
  ) {}

  wave(placard: Placard): void {
    this.waves[placard] = (this.waves[placard] ?? 0) + 1;
  }

  /** What this instance has to tell the others, or null when nothing changed. */
  takePart(watching: number, now = Date.now()): CrowdPart | null {
    const { waves, lastPart } = this;
    const hasNews = Object.keys(waves).length > 0 || watching !== lastPart.watching;
    const isHeartbeatDue = watching > 0 && now - lastPart.at >= HEARTBEAT_MS;
    if (!hasNews && !isHeartbeatDue) return null;
    this.waves = {};
    this.lastPart = { watching, at: now };
    return { type: "crowd_part", matchId: this.matchId, instanceId: this.instanceId, watching, waves };
  }

  /** Adds news from any instance. Returns what to tell the fans here, or null when it is not news. */
  merge(part: CrowdPart, now = Date.now()): CrowdMessage | null {
    this.parts.set(part.instanceId, { watching: part.watching, at: now });
    let watching = 0;
    for (const [instanceId, each] of this.parts) {
      if (now - each.at > EXPIRES_MS) this.parts.delete(instanceId);
      else watching += each.watching;
    }
    if (watching === this.latest?.watching && Object.keys(part.waves).length === 0) return null;
    this.latest = { type: "crowd", matchId: this.matchId, watching, waves: {} };
    return { ...this.latest, waves: part.waves };
  }
}

const waveMessage = z.object({ type: z.literal("wave"), placard: z.enum(PLACARDS) });

/** Reads an untrusted client message. Null for anything but a wave. */
export function readWave(raw: string): Placard | null {
  try {
    return waveMessage.parse(JSON.parse(raw)).placard;
  } catch {
    return null;
  }
}
