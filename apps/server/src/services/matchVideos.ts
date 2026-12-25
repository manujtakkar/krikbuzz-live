import { eq } from "drizzle-orm";
import { z } from "zod";
import type { MatchVideo } from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { matchVideos } from "../db/schema";
import { HttpError } from "../errors";

const TIMEOUT_MS = 6_000;
const about = z.object({ title: z.string().min(1).max(300), author_name: z.string().min(1).max(200) });

/** The identifier in any usual form of a link to YouTube, or null for every other address. */
export function youtubeIdOf(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, "");
  const id =
    host === "youtu.be"
      ? url.pathname.slice(1)
      : host === "youtube.com"
        ? (url.searchParams.get("v") ?? /^\/(?:live|embed)\/([^/]+)/.exec(url.pathname)?.[1])
        : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/**
 * The live pictures of a match belong to its broadcaster, so we never copy or relay them. An admin can point
 * a match to a video on YouTube, and the page shows YouTube's own player.
 */
export class MatchVideos {
  constructor(
    private readonly db: Db,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async get(matchId: string): Promise<MatchVideo | null> {
    const [row] = await this.db.select().from(matchVideos).where(eq(matchVideos.matchId, matchId));
    return row ? { youtubeId: row.youtubeId, title: row.title, channel: row.channel } : null;
  }

  async set(matchId: string, link: string | null): Promise<MatchVideo | null> {
    if (link === null) {
      await this.db.delete(matchVideos).where(eq(matchVideos.matchId, matchId));
      return null;
    }
    const youtubeId = youtubeIdOf(link);
    if (!youtubeId) throw new HttpError(400, "invalid_input", "url: must be a link to a video on YouTube");
    const video = { youtubeId, ...(await this.ask(youtubeId)) };
    await this.db
      .insert(matchVideos)
      .values({ matchId, ...video })
      .onConflictDoUpdate({ target: matchVideos.matchId, set: video });
    return video;
  }

  /** YouTube names the title and the channel, and refuses when the owner does not allow other pages. */
  private async ask(youtubeId: string): Promise<{ title: string; channel: string }> {
    const page = encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`);
    const response = await this.fetcher(`https://www.youtube.com/oembed?format=json&url=${page}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
    if (!response) throw new HttpError(503, "unavailable", "YouTube did not answer. Try again.");
    if (response.status === 401 || response.status === 403)
      throw new HttpError(409, "conflict", "The owner of this video does not allow it on other pages.");
    const parsed = response.ok ? about.safeParse(await response.json().catch(() => null)) : null;
    if (!parsed?.success) throw new HttpError(404, "not_found", "YouTube does not know this video.");
    return { title: parsed.data.title, channel: parsed.data.author_name };
  }
}
