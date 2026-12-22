import type { BallMessage } from "@krikbuzz/shared";

const weight = (ball: BallMessage) =>
  ball.wicket ? 3 : ball.boundary === 6 ? 2 : ball.boundary === 4 ? 1 : 0;

/**
 * The ball to read out next. A voice can fall behind when balls come fast. Then the biggest news goes
 * first, and older small news is dropped, as a radio commentator would do.
 */
export function pickNextBall(balls: BallMessage[], after: number): BallMessage | null {
  const waiting = balls.slice(-6).filter((ball) => ball.seq > after && ball.commentary !== null);
  return waiting.reduce<BallMessage | null>(
    (best, ball) => (best && weight(best) > weight(ball) ? best : ball),
    null,
  );
}
