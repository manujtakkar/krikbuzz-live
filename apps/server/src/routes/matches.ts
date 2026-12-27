import { pipeline, Readable } from "node:stream";
import { createGzip } from "node:zlib";
import type { FastifyInstance } from "fastify";
import { matchOfTeam, otherTeam, scoreOf } from "@krikbuzz/shared";
import { z } from "zod";
import type { Db } from "../db/client";
import { parse } from "../http";
import type { Films } from "../services/films";
import type { BallHistory } from "../services/history";
import {
  getLastBalls,
  getMatch,
  getRoundBalls,
  listMatches,
  replayFrom,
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

/** With a round, that match as far as it has been played. */
const filmQuery = z.object({ round: z.coerce.number().int().min(1).max(MAX_SEQ).optional() });

export function matchRoutes(app: FastifyInstance, db: Db, history: BallHistory, films: Films): void {
  app.get("/api/matches", async () => ({ matches: (await listMatches(db)).map(toMatchSummary) }));

  app.get<MatchParams>("/api/matches/:id", async (request) => {
    const match = await getMatch(db, request.params.id);
    return { match: toMatchSummary(match), snapshot: toStateMessage(match) };
  });

  /** The newest finished match, whole. For a real match that is the match as it was. */
  app.get<MatchParams>("/api/matches/:id/film", async (request) => {
    const { round } = parse(filmQuery, request.query);
    return round ? films.ofRound(request.params.id, round) : films.get(request.params.id);
  });

  app.get<MatchParams>("/api/matches/:id/balls", async (request, reply) => {
    const { id } = request.params;
    const { since, last, round, innings } = parse(ballsQuery, request.query);
    const match = await getMatch(db, id);
    if (last) {
      const recent = await getLastBalls(db, id, last);
      return { balls: recent.filter((ball) => ball.seq > since) };
    }
    if (round) return { balls: await getRoundBalls(db, id, round, innings && (Number(innings) as 1 | 2)) };

    const json = Readable.from(streamBalls(history, id, await replayFrom(db, match, since)));
    void reply.type("application/json").header("vary", "accept-encoding");
    if (!/\bgzip\b/.test(request.headers["accept-encoding"] ?? "")) return reply.send(json);
    // Balls repeat the same fields, so this makes them about 15 times smaller.
    return reply.header("content-encoding", "gzip").send(pipeline(json, createGzip(), () => {}));
  });
}

/** Writes `{"balls":[...]}` a chunk at a time, and reads the next chunk only when this one has been sent. */
async function* streamBalls(history: BallHistory, matchId: string, since: number): AsyncGenerator<string> {
  yield '{"balls":[';
  let separator = "";
  for (let last = since; ;) {
    const chunk = await history.after(matchId, last);
    if (chunk.length === 0) break;
    yield separator + chunk.map((ball) => ball.json).join(",");
    separator = ",";
    last = chunk.at(-1)!.seq;
  }
  yield "]}";
}

function toMatchSummary(match: MatchRow) {
  const { state } = match;
  const battingFirst = state.innings[0]!.battingTeamId;
  const { teams, record } = matchOfTeam(battingFirst);
  return {
    ...scoreOf(match.id, match.state),
    title: match.title,
    // Every match starts again after its last ball, so it is live even in the moment between two rounds.
    status: "live" as const,
    /** Set for a real match that is played again: when and where it was really played. */
    record,
    round: match.round,
    lastSeq: match.lastSeq,
    teams: teams.map(({ id, name, code }) => ({ id, name, code })),
    battingFirst,
    bowlingFirst: otherTeam(battingFirst).id,
    currentInnings: state.currentInnings,
  };
}
