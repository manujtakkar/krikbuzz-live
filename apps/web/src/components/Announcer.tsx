import type { BallMessage, Prediction } from "@krikbuzz/shared";
import type { Feed } from "../lib/feed";
import { findPrediction } from "../lib/match";
import { myPredictions } from "../lib/predictions";
import { useStore } from "../lib/store";

/**
 * Tells screen readers about wickets, the end of an over and how this fan's own prediction went. Every ball
 * would be noise. Each text changes once for each event, so nothing is said twice.
 */
export function Announcer({ feed }: { feed: Feed }) {
  const { list } = useStore(myPredictions);
  const latest = feed.balls.findLast((ball) => ball.wicket !== null || endsOver(ball));
  const mine = feed.lastResult && findPrediction(list, feed.lastResult);
  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {latest && describe(latest)}
      </p>
      <p role="status" aria-live="polite" className="sr-only" data-testid="my-result">
        {mine?.status === "settled" && describeResult(mine)}
      </p>
    </>
  );
}

const endsOver = (ball: BallMessage) =>
  ball.ballInOver === 6 && ball.extraType !== "wide" && ball.extraType !== "noball";

function describe(ball: BallMessage): string {
  const score = `${ball.score.runs} for ${ball.score.wickets}`;
  const wicket = ball.wicket ? `Wicket. ${ball.playerOut} is out. ` : "";
  return `${wicket}${endsOver(ball) ? `End of over ${ball.over}. ` : ""}${score}.`;
}

const describeResult = ({ over, actualRuns, bucket, points }: Prediction) =>
  `Your prediction for over ${over}: you said ${bucket.replace("-", " to ")}, it was ${actualRuns}. ` +
  `You get ${points} points.`;
