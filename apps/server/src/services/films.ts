import {
  applyBall,
  describeBall,
  findMatch,
  type BallMessage,
  type Delivery,
  type Film,
  type MatchState,
} from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { sourceOf } from "./ballSources";
import { getMatch, getRoundBalls } from "./matches";

/** Commentary can get better while the app runs, so a film is not kept for ever. */
const KEEP_MS = 10 * 60_000;

/** Whole matches, for the pages that jump about in one: "What if?" and the highlights. */
export class Films {
  private readonly kept = new Map<string, { round: number; at: number; film: Promise<Film> }>();

  constructor(
    private readonly db: Db,
    private readonly addCommentary: (balls: BallMessage[]) => Promise<BallMessage[]>,
  ) {}

  async get(matchId: string): Promise<Film> {
    const match = await getMatch(this.db, matchId);
    // A real match is the same in every round. The demo match shows the newest one that has ended.
    const isReal = Boolean(findMatch(matchId)?.record);
    const round = isReal ? 1 : match.state.status === "complete" ? match.round : match.round - 1;
    const kept = this.kept.get(matchId);
    if (kept && kept.round === round && Date.now() - kept.at < KEEP_MS) return kept.film;
    const film = this.make(matchId, round, isReal);
    this.kept.set(matchId, { round, at: Date.now(), film });
    // The next one who asks tries again.
    film.catch(() => this.kept.delete(matchId));
    return film;
  }

  /** One round of the demo match as far as it has been played, for "What if?" on a ball of right now. */
  async ofRound(matchId: string, round: number): Promise<Film> {
    const match = await getMatch(this.db, matchId);
    if (findMatch(matchId)?.record) return this.get(matchId);
    const start = sourceOf(matchId).firstState(round);
    const stored = round <= match.round ? await getRoundBalls(this.db, matchId, round) : [];
    // Its first balls may have been deleted already. Then the newest whole match is the next best thing.
    if (stored.length === 0 || !fits(stored, start)) return this.get(matchId);
    return filmOf(matchId, start, await this.addCommentary(stored));
  }

  private async make(matchId: string, round: number, isReal: boolean): Promise<Film> {
    const source = sourceOf(matchId);
    if (!isReal && round > 0) {
      const stored = await getRoundBalls(this.db, matchId, round);
      const start = source.firstState(round);
      if (isWhole(stored, start)) return filmOf(matchId, start, await this.addCommentary(stored));
    }
    // From the scorer's book, or from the script before the first demo match has ended.
    const played = Math.max(1, round);
    const start = source.firstState(played);
    const balls: BallMessage[] = [];
    for (let state = start; state.status === "live";) {
      const delivery = source.nextBall(state, played);
      state = applyBall(state, delivery);
      balls.push(describeBall(delivery, state, { matchId, seq: balls.length + 1, round: played }));
    }
    return filmOf(matchId, start, await this.addCommentary(balls));
  }
}

const filmOf = (matchId: string, start: MatchState, balls: BallMessage[]): Film => ({
  matchId,
  battingFirstTeamId: start.innings[0]!.battingTeamId,
  balls,
});

/** The state after these balls, or null when the oldest ones have been deleted already. */
function fits(balls: Delivery[], start: MatchState): MatchState | null {
  try {
    return balls.reduce(applyBall, start);
  } catch {
    return null;
  }
}
const isWhole = (balls: Delivery[], start: MatchState) => fits(balls, start)?.status === "complete";
