import { useEffect, useState } from "react";
import type { BallMessage } from "@krikbuzz/shared";
import { GIVE_UP_MS } from "../lib/caption";
import { lineOf, type Language, type Line } from "../lib/language";

/** A ball in words, in the list. The place stays empty until the words come, so they do not change at once. */
export function Commentary({ ball, language }: { ball: BallMessage; language: Language }) {
  const line = lineOf(ball, language);
  const [isLate, setIsLate] = useState(false);
  const isWaiting = line === null && !isLate;
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => setIsLate(true), GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [isWaiting]);
  if (isWaiting) return <span aria-hidden="true">&nbsp;</span>;
  return <LineText line={line} ball={ball} />;
}

/** Without a line, this is just the result. */
export function LineText({ line, ball }: { line: Line | null; ball: BallMessage }) {
  if (!line) return <span>{plainResult(ball)}</span>;
  return (
    <>
      <span lang={line.language}>{line.text}</span>
      {line.source === "ai" && (
        <abbr
          title="Written by AI from the ball data, and checked against it"
          className="ml-1.5 rounded-sm border border-current px-1 align-middle text-xs no-underline"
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
