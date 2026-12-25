import { shortNameOf, type BallMessage } from "@krikbuzz/shared";
import type { Line } from "./language";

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

const LONGEST_CALL = 75;

/**
 * What the radio says about a ball. In the demo match a ball comes every two seconds, and a whole sentence
 * takes twice as long. So small balls get a short call, the score at the end of an over, and only the big
 * moments get their sentence. A voice that tried to read everything would always be some balls behind.
 */
export function callOf(ball: BallMessage, line: Line, isFast: boolean): string {
  if (!isFast) return line.text;
  if (weight(ball) > 0) return firstSentences(line.text, LONGEST_CALL);
  const isHindi = line.language === "hi";
  const { extraType, runs } = ball;
  const isLastOfOver = ball.ballInOver === 6 && extraType !== "wide" && extraType !== "noball";
  if (isLastOfOver) {
    const { runs: total, wickets } = ball.score;
    return isHindi ? `ओवर पूरा। ${total} पर ${wickets}।` : `End of the over. ${total} for ${wickets}.`;
  }
  if (extraType === "wide") return isHindi ? "वाइड।" : "Wide.";
  if (extraType === "noball") return isHindi ? "नो बॉल।" : "No-ball.";
  if (runs === 0) return isHindi ? "कोई रन नहीं।" : "No run.";
  if (isHindi) return `${runs} रन।`;
  if (extraType) return `${runs} ${runs === 1 ? "extra" : "extras"}.`;
  return `${runs === 1 ? "Single" : runs} to ${shortNameOf(ball.batter)}.`;
}

/** Whole sentences only, as many as fit, and always at least one. */
function firstSentences(text: string, limit: number): string {
  const sentences = text.match(/[^.!?।]+[.!?।]*\s*/g) ?? [text];
  let said = sentences[0]!;
  for (const next of sentences.slice(1)) {
    if (said.length + next.length > limit) break;
    said += next;
  }
  return said.trim();
}
