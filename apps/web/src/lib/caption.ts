import { useEffect, useState } from "react";
import type { BallMessage } from "@krikbuzz/shared";
import { HIT_AT, planPlay } from "./ground";
import { lineOf, type Language, type Line } from "./language";

/** Not before the ball has got somewhere, or the words would give the result away. */
function showsAfter(ball: BallMessage): number {
  const { moment, endsAt } = planPlay(ball);
  return moment ? endsAt - 150 : HIT_AT + 120;
}
/** The commentary comes some milliseconds after its ball. Without it, the plain result is shown after this. */
export const GIVE_UP_MS = 1_500;

export interface Caption {
  seq: number;
  /** Null when no commentary came in time. */
  line: Line | null;
  ball: BallMessage;
}

/**
 * The one line that fans read during play. It changes once for each ball: the last line stays until the new
 * one is complete, and a better line that the AI writes later goes to the list only, not under a reader's eyes.
 */
export function useCaption(ball: BallMessage, language: Language, isMoving: boolean): Caption {
  const line = lineOf(ball, language);
  const [shown, setShown] = useState<Caption & { language: Language }>({
    seq: ball.seq,
    line,
    ball,
    language,
  });
  const isSettled = shown.seq === ball.seq && shown.language === language && shown.line !== null;
  // A choice of the fan, such as another language or an older ball, is answered at once.
  if (!isSettled && line && (!isMoving || shown.language !== language))
    setShown({ seq: ball.seq, line, ball, language });

  const hasLine = line !== null;
  useEffect(() => {
    if (isSettled) return;
    const wait = hasLine ? showsAfter(ball) : GIVE_UP_MS;
    const timer = setTimeout(
      () => setShown({ seq: ball.seq, line: lineOf(ball, language), ball, language }),
      wait,
    );
    return () => clearTimeout(timer);
    // The ball object is a new one whenever its commentary changes, which `hasLine` stands for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ball.seq, language, hasLine, isSettled]);
  return shown;
}
