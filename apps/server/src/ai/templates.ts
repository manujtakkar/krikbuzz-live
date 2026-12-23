import type { WicketKind } from "@krikbuzz/shared";
import type { BallFacts } from "./ballFacts";

/** The kinds of ball that templates tell apart. */
type Occasion =
  WicketKind | "own catch" | "wide" | "noball" | "bye" | "legbye" | "four" | "six" | "runs" | "dot";

function occasionOf({ wicket, bowler, extraType, boundary, runs }: BallFacts): Occasion {
  if (wicket) return wicket.kind === "caught" && wicket.fielder === bowler ? "own catch" : wicket.kind;
  if (extraType) return extraType;
  if (boundary) return boundary === 6 ? "six" : "four";
  return runs > 0 ? "runs" : "dot";
}

type Template<Words> = (words: Words) => string;

export interface Templates<Words> {
  /** Lines that need nothing but the result, because some balls have no record of the shot. */
  plain: Record<Occasion, Template<Words>[]>;
  /** Lines about the shot. "Fielded" is a dot ball that went somewhere. */
  withShot: Record<"block" | "miss" | "fielded" | "runs" | "four" | "six", Template<Words>[]>;
}

/** Every line that fits this ball. */
function fitting<Words>({ plain, withShot }: Templates<Words>, facts: BallFacts): Template<Words>[] {
  const { stroke, zone } = facts;
  const occasion = occasionOf(facts);
  if (occasion === "dot" && (stroke === "block" || stroke === "miss")) return withShot[stroke];
  if (occasion === "dot" && zone) return withShot.fielded;
  const isScoring = occasion === "runs" || occasion === "four" || occasion === "six";
  return isScoring && zone ? [...withShot[occasion], ...plain[occasion]] : plain[occasion];
}

/** `variant` picks among the lines that fit, so that neighbours differ. */
export function fillTemplate<Words>(
  templates: Templates<Words>,
  facts: BallFacts,
  variant: number,
  words: Words,
): string {
  const options = fitting(templates, facts);
  return options[variant % options.length]!(words);
}
