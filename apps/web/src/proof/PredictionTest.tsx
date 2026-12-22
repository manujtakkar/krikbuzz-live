import { useState } from "react";
import type { MatchState } from "@krikbuzz/shared";
import { api, ApiError } from "../lib/api";
import { nextPredictableOver } from "../lib/match";
import { requireLogin } from "../lib/session";
import { TestPanel, useTest, VerdictLine } from "./TestPanel";

const TAPS = 10;

export function PredictionTest({ state }: { state: MatchState }) {
  const [answers, setAnswers] = useState<number[]>([]);
  const { isRunning, verdict, start } = useTest(async () => {
    if (!requireLogin("Predictions belong to an account, so this test needs one.")) return null;
    const next = nextPredictableOver(state);
    if (!next) throw new Error("This match has no over left to predict. Try again when the next one starts.");
    setAnswers([]);
    const answer = async () => {
      try {
        await api.predict({ ...next, bucket: "6-10" });
        return 201;
      } catch (error) {
        return error instanceof ApiError ? error.status : 0;
      }
    };
    const statuses = await Promise.all(Array.from({ length: TAPS }, answer));
    setAnswers(statuses);
    const saved = statuses.filter((status) => status === 201).length;
    const refused = statuses.filter((status) => status === 409).length;
    if (saved === 0 && refused === TAPS) {
      return {
        isGood: true,
        text: `You had already predicted over ${next.over}, so all ${TAPS} were refused. Wait for the next over to see one get through.`,
      };
    }
    return {
      isGood: saved === 1 && refused === TAPS - 1,
      text: `${saved} saved, ${refused} refused. You now have one prediction for over ${next.over}: 6 to 10 runs. It counts on the leaderboard.`,
    };
  });

  return (
    <TestPanel
      title="Tap ten times"
      claim="One prediction per fan per over, even when ten requests arrive at the same moment."
      how="The database holds one row per fan and over, with a unique index that no second request can pass. A prediction also locks the match row that the next ball must lock, so a late tap can never slip in after the over has begun."
    >
      <button className="btn" disabled={isRunning} onClick={() => void start()}>
        {isRunning ? "Sending…" : `Send ${TAPS} predictions at once`}
      </button>
      {answers.length > 0 && (
        <ol aria-label="Answers from the server" className="numeric flex flex-wrap gap-1.5">
          {answers.map((status, index) => (
            <li
              key={index}
              className={`rounded-plate px-2 py-1 font-board text-lg font-bold ${status === 201 ? "bg-lamp text-night" : "bg-plate text-dust"}`}
            >
              {status || "failed"}
            </li>
          ))}
        </ol>
      )}
      <VerdictLine verdict={verdict} />
    </TestPanel>
  );
}
