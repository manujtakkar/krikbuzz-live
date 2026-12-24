import type { FastifyBaseLogger } from "fastify";
import type { WorldMatch, WorldScores } from "@krikbuzz/shared";
import { z } from "zod";

/** The free plan of CricketData allows 100 requests a day. One every 16 minutes stays below that. */
export const REFRESH_MS = 16 * 60_000;
const TIMEOUT_MS = 8_000;
const ADDRESS = "https://api.cricapi.com/v1/currentMatches";

const answer = z.object({
  status: z.literal("success"),
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: z.string().default(""),
      venue: z.string().default(""),
      teams: z.array(z.string()).default([]),
      teamInfo: z.array(z.object({ name: z.string(), shortname: z.string().optional() })).default([]),
      score: z
        .array(z.object({ r: z.number(), w: z.number(), o: z.number(), inning: z.string() }))
        .default([]),
      matchStarted: z.boolean().default(false),
      matchEnded: z.boolean().default(false),
    }),
  ),
});

/**
 * Scores of real matches from a data provider. They are asked for only when a fan looks, and everybody gets
 * the same answer, so the number of fans does not change the number of requests. Nothing in our own
 * matches waits for this.
 */
export class WorldService {
  private scores: WorldScores;
  private askedAt = 0;
  private asking: Promise<void> | null = null;

  constructor(
    private readonly key: string | undefined,
    private readonly log: Pick<FastifyBaseLogger, "warn">,
    private readonly load: typeof fetch = fetch,
  ) {
    this.scores = { isConnected: Boolean(key), updatedAt: null, matches: [] };
  }

  async get(now = Date.now()): Promise<WorldScores> {
    if (this.key && now - this.askedAt >= REFRESH_MS) {
      this.askedAt = now;
      this.asking = this.refresh(now).finally(() => (this.asking = null));
    }
    // Only the first fans wait. After that, the last scores are better than waiting.
    if (this.scores.updatedAt === null) await this.asking;
    return this.scores;
  }

  private async refresh(now: number): Promise<void> {
    try {
      const url = `${ADDRESS}?${new URLSearchParams({ apikey: this.key!, offset: "0" })}`;
      const response = await this.load(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const { data } = answer.parse(await response.json());
      this.scores = { isConnected: true, updatedAt: now, matches: data.map(toWorldMatch).sort(byStage) };
    } catch (error) {
      // The address has the key in it, so the error itself is not logged.
      this.log.warn(
        { problem: error instanceof Error ? error.name : "unknown" },
        "No scores of real matches",
      );
    }
  }
}

const ORDER = { live: 0, finished: 1, upcoming: 2 };
const hasScore = (match: WorldMatch) => match.teams.some(({ score }) => score !== null);
/** What is on now comes first, and there the matches that already have a score. */
const byStage = (a: WorldMatch, b: WorldMatch) =>
  ORDER[a.stage] - ORDER[b.stage] || Number(hasScore(b)) - Number(hasScore(a));

function toWorldMatch(match: z.output<typeof answer>["data"][number]): WorldMatch {
  // "India vs Australia, 3rd T20I, Australia tour of India, 2026": the league follows the second comma.
  const [title = match.name, occasion = "", ...league] = match.name.split(", ");
  const battedBy = match.score.map(({ inning }) =>
    match.teams.findIndex((name) => inning.toLowerCase().startsWith(name.toLowerCase())),
  );
  // The provider sometimes names one side for both innings. The second innings is always the other side's.
  if (match.teams.length === 2 && battedBy.length === 2 && battedBy[0] === battedBy[1] && battedBy[0] !== -1)
    battedBy[1] = 1 - battedBy[0]!;
  return {
    id: match.id,
    league: league.join(", ") || occasion || "Other matches",
    title: league.length > 0 ? `${title}, ${occasion}` : title,
    status: match.status,
    venue: match.venue,
    stage: match.matchEnded ? "finished" : match.matchStarted ? "live" : "upcoming",
    teams: match.teams.map((name, team) => {
      const innings = match.score.filter((_, index) => battedBy[index] === team);
      return {
        name,
        code: match.teamInfo.find((each) => each.name === name)?.shortname ?? name.slice(0, 3).toUpperCase(),
        score: innings.map(({ r, w, o }) => `${r}/${w} (${o})`).join(" & ") || null,
      };
    }),
  };
}
