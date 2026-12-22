import {
  applyBall,
  ballLabel,
  createMatchState,
  currentInnings,
  formatBallNumber,
  nextDelivery,
  scriptForRound,
  type BallMessage,
  type StateMessage,
} from "@krikbuzz/shared";

/** Plays the script and returns every message a server would send, plus the state after each ball. */
export function script(count: number): { balls: BallMessage[]; states: StateMessage[] } {
  let round = 1;
  let state = createMatchState(scriptForRound(1).battingFirstTeamId);
  const balls: BallMessage[] = [];
  const states: StateMessage[] = [{ type: "state", matchId: "demo", title: "", round, lastSeq: 0, state }];
  for (let seq = 1; seq <= count; seq++) {
    if (state.status === "complete") state = createMatchState(scriptForRound(++round).battingFirstTeamId);
    const delivery = nextDelivery(state, scriptForRound(round).seed);
    const battingTeamId = currentInnings(state).battingTeamId;
    state = applyBall(state, delivery);
    balls.push({
      ...delivery,
      type: "ball",
      matchId: "demo",
      seq,
      round,
      ts: 0,
      battingTeamId,
      ballNumber: formatBallNumber(delivery),
      runs: delivery.batRuns + delivery.extraRuns,
      label: ballLabel(delivery),
      batter: "",
      nonStriker: "",
      bowler: "",
      playerOut: null,
      fielder: null,
      score: { runs: 0, wickets: 0, legalBalls: 0, overs: "" },
      commentary: null,
      commentarySource: null,
      commentaryHi: null,
      commentaryHiSource: null,
    });
    states.push({ type: "state", matchId: "demo", title: "", round, lastSeq: seq, state });
  }
  return { balls, states };
}
