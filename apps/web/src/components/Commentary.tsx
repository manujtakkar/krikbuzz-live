import type { BallMessage } from "@krikbuzz/shared";
import { lineOf, type Language } from "../lib/language";

/** A ball in words. Until the commentary arrives this is just the result. */
export function Commentary({ ball, language }: { ball: BallMessage; language: Language }) {
  const line = lineOf(ball, language);
  if (!line) return <span className="text-dust">{plainResult(ball)}</span>;
  return (
    <>
      <span lang={line.language}>{line.text}</span>
      {line.source === "ai" && (
        <abbr
          title="Written by AI from the ball data, and checked against it"
          className="ml-1.5 rounded-sm border border-line px-1 align-middle text-xs text-dust no-underline"
        >
          AI
        </abbr>
      )}
    </>
  );
}

function plainResult(ball: BallMessage): string {
  if (ball.wicket) return `Wicket. ${ball.playerOut} is out.`;
  return ball.runs === 0 ? "No run." : `${ball.runs} ${ball.runs === 1 ? "run" : "runs"}.`;
}
