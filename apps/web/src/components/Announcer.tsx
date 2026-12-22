import type { BallMessage } from "@krikbuzz/shared";

/** The one live region. It speaks for wickets and over ends only, because every ball would be noise. */
export function Announcer({ balls }: { balls: BallMessage[] }) {
  const latest = balls.findLast((ball) => ball.wicket !== null || endsOver(ball));
  return (
    <p role="status" aria-live="polite" className="sr-only">
      {latest && describe(latest)}
    </p>
  );
}

const endsOver = (ball: BallMessage) =>
  ball.ballInOver === 6 && ball.extraType !== "wide" && ball.extraType !== "noball";

function describe(ball: BallMessage): string {
  const score = `${ball.score.runs} for ${ball.score.wickets}`;
  const wicket = ball.wicket ? `Wicket. ${ball.playerOut} is out. ` : "";
  return `${wicket}${endsOver(ball) ? `End of over ${ball.over}. ` : ""}${score}.`;
}
