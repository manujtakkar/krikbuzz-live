import { currentInnings } from "./engine";
import { getPlayer } from "./matches";
import type { MatchState } from "./types";

/**
 * Questions that fit this moment of the match, for the buttons on the Ask tab. A server test checks that
 * code answers each of them at every stage of a match, so a tap on a button never costs an AI request.
 */
export function suggestQuestions(state: MatchState): string[] {
  const isChase = state.target !== null;
  const [best] = [...currentInnings(state).batters].sort((a, b) => b.runs - a.runs);
  return [
    "What's the score?",
    isChase ? "How many runs are needed?" : "How many overs are left?",
    best!.runs > 0 && `Where has ${getPlayer(best!.playerId).shortName} scored?`,
    "How big is the partnership?",
    "Which over had the most runs?",
    "Who has bowled the most dot balls?",
    "Who hit the last six?",
    isChase && "How do the innings compare?",
  ].filter((question) => question !== false);
}
