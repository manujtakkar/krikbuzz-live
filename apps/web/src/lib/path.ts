import { chooseShotFor, type BallMessage, type Shot } from "@krikbuzz/shared";

/**
 * Where a few famous balls went, as every report of the match says. For all other balls of real matches the
 * record has no direction, so the ground draws one that fits the result, and the page says so.
 */
const FAMOUS: Record<string, Shot> = {
  "ind-sa-2024 2 19.1 W": { stroke: "loft", zone: "long off" },
  "ind-pak-2022 2 18.5 6": { stroke: "loft", zone: "long on" },
  "ind-pak-2022 2 18.6 6": { stroke: "flick", zone: "fine leg" },
};

export function withPath(ball: BallMessage): BallMessage {
  if (ball.shot || ball.extraType === "wide") return ball;
  const known = FAMOUS[`${ball.matchId} ${ball.innings} ${ball.ballNumber} ${ball.label}`];
  return { ...ball, shot: known ?? chooseShotFor(ball, ball.battingTeamId, ball.seq) };
}
