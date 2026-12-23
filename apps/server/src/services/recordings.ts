import {
  createMatchState,
  currentInnings,
  getTeam,
  matchOfTeam,
  nextBallPosition,
  type Delivery,
  type ExtraType,
  type MatchState,
  type Team,
  type WicketKind,
} from "@krikbuzz/shared";

/**
 * The balls of a real match, as in a scorer's book. Only what the score cannot tell is written down. Who
 * is on strike and which ball of the over it is, the engine knows.
 */
export interface Recording {
  innings: { team: string; overs: RecordedOver[] }[];
}

export interface RecordedOver {
  bowler: string;
  /** The same labels as on the over strip in the app, such as ". 4 1wd W 1lb 2". */
  balls: string;
  /** One entry for each W, in the same order. */
  out?: { who: string; how: WicketKind; by?: string }[];
}

export function firstState({ innings }: Recording, teams: readonly Team[]): MatchState {
  return createMatchState(teams.find((team) => team.name === innings[0]!.team)!.id);
}

/** The ball that came after this state in the real match. */
export function nextRecordedBall(recording: Recording, state: MatchState): Delivery {
  const innings = currentInnings(state);
  const position = nextBallPosition(innings);
  const { bowler, balls, out = [] } = recording.innings[innings.number - 1]!.overs[position.over - 1]!;
  const last = innings.overs.at(-1);
  const bowled = last && !last.complete ? last.balls : [];
  const label = balls.split(" ")[bowled.length]!;
  const wicketsBefore = bowled.filter((each) => each.endsWith("W")).length;

  const batting = getTeam(innings.battingTeamId);
  const bowling = getTeam(innings.bowlingTeamId);
  const wicket = label.endsWith("W") ? out[wicketsBefore]! : null;
  return {
    innings: innings.number,
    ...position,
    strikerId: innings.strikerId,
    nonStrikerId: innings.nonStrikerId,
    bowlerId: idOf(bowling, bowler),
    ...readLabel(label),
    freeHit: innings.freeHitNext,
    wicket: wicket && {
      kind: wicket.how,
      playerOutId: idOf(batting, wicket.who),
      ...(wicket.by ? { fielderId: idOf(bowling, wicket.by) } : {}),
    },
    shot: null, // The public record does not say where a ball went.
  };
}

const EXTRAS: Record<string, ExtraType> = { wd: "wide", nb: "noball", b: "bye", lb: "legbye" };

/** The opposite of `ballLabel` in the engine: "5nb" is a no-ball that was hit for four. */
export function readLabel(label: string): Pick<Delivery, "batRuns" | "boundary" | "extraType" | "extraRuns"> {
  const [, digits, suffix] = /^(\d*)\.?(wd|nb|b|lb)?W?$/.exec(label)!;
  const extraType = suffix ? EXTRAS[suffix]! : null;
  const runs = Number(digits || 0);
  const extraRuns = extraType === "noball" ? 1 : extraType ? runs : 0;
  const batRuns = runs - extraRuns;
  return { batRuns, boundary: batRuns === 4 || batRuns === 6 ? batRuns : null, extraType, extraRuns };
}

function idOf(team: Team, shortName: string): string {
  const player = team.players.find((each) => each.shortName === shortName);
  if (!player) throw new Error(`${shortName} did not play for ${team.name} in ${matchOfTeam(team.id).title}`);
  return player.id;
}
