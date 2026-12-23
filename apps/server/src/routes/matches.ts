import { pipeline, Readable } from "node:stream";
import { createGzip } from "node:zlib";
import type { FastifyInstance } from "fastify";
import { formatOvers, matchOfTeam, otherTeam } from "@krikbuzz/shared";
import { z } from "zod";
import type { Db } from "../db/client";
import { parse } from "../http";
import {
  getBallsAfter,
  getLastBalls,
  getMatch,
  getRoundBalls,
  listMatches,
  PAGE_SIZE,
  requireMatch,
  startForNewViewer,
  toStateMessage,
  type MatchRow,
} from "../services/matches";

export type MatchParams = { Params: { id: string } };

const MAX_SEQ = 2_147_483_647;
const ballsQuery = z.object({
  since: z
    .string()
    .regex(/^\d+$/, "must be a whole number, 0 or more")
    .transform(Number)
    .refine((value) => value <= MAX_SEQ, "is too large")
    .default(0),
  /** Returns only the newest N balls. The web app uses it for a fast first load. */
  last: z.coerce.number().int().min(1).max(200).optional(),
  /** Returns one whole match, or one innings of it. Every stored ball can be read this way. */
  round: z.coerce.number().int().min(1).max(MAX_SEQ).optional(),
  innings: z.enum(["1", "2"]).optional(),
});

export function matchRoutes(app: FastifyInstance, db: Db): void {
  app.get("/api/matches", async () => ({ matches: (await listMatches(db)).map(toMatchSummary) }));

  app.get<MatchParams>("/api/matches/:id", async (request) => {
    const match = await getMatch(db, request.params.id);
    return { match: toMatchSummary(match), snapshot: toStateMessage(match) };
  });

  app.get<MatchParams>("/api/matches/:id/balls", async (request, reply) => {
    const { id } = request.params;
    const { since, last, round, innings } = parse(ballsQuery, request.query);
    await requireMatch(db, id);
    if (last) {
      const recent = await getLastBalls(db, id, last);
      return { balls: recent.filter((ball) => ball.seq > since) };
    }
    if (round) return { balls: await getRoundBalls(db, id, round, innings && (Number(innings) as 1 | 2)) };

    const start = since === 0 ? await startForNewViewer(db, id) : since;
    const json = Readable.from(streamBalls(db, id, start));
    void reply.type("application/json").header("vary", "accept-encoding");
    if (!/\bgzip\b/.test(request.headers["accept-encoding"] ?? "")) return reply.send(json);
    // Balls repeat the same fields, so this makes them about 15 times smaller.
    return reply.header("content-encoding", "gzip").send(pipeline(json, createGzip(), () => {}));
  });
}

/** Writes `{"balls":[...]}` a page at a time, so a long history never blocks live delivery. */
async function* streamBalls(db: Db, matchId: string, since: number): AsyncGenerator<string> {
  yield '{"balls":[';
  let cursor = since;
  let isFirst = true;
  for (;;) {
    const page = await getBallsAfter(db, matchId, cursor);
    if (page.length > 0) {
      yield (isFirst ? "" : ",") + page.map((ball) => JSON.stringify(ball)).join(",");
      isFirst = false;
      cursor = page.at(-1)!.seq;
    }
    if (page.length < PAGE_SIZE) break;
  }
  yield "]}";
}

function toMatchSummary(match: MatchRow) {
  const { state } = match;
  const battingFirst = state.innings[0]!.battingTeamId;
  return {
    id: match.id,
    title: match.title,
    // Every match starts again after its last ball, so it is live even in the moment between two rounds.
    status: "live" as const,
    round: match.round,
    lastSeq: match.lastSeq,
    teams: matchOfTeam(battingFirst).teams.map(({ id, name, code }) => ({ id, name, code })),
    battingFirst,
    bowlingFirst: otherTeam(battingFirst).id,
    currentInnings: state.currentInnings,
    target: state.target,
    result: state.result?.text ?? null,
    score: state.innings.map((innings) => ({
      innings: innings.number,
      teamId: innings.battingTeamId,
      runs: innings.runs,
      wickets: innings.wickets,
      overs: formatOvers(innings.legalBalls),
    })),
  };
}
