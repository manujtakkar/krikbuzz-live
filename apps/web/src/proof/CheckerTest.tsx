import { useState } from "react";
import { getTeam, type BallMessage, type LineVerdict, type RefusedLine } from "@krikbuzz/shared";
import { FormError, useRequestError } from "../components/Notice";
import { api } from "../lib/api";
import { TestPanel } from "./TestPanel";

/** The truth, and then lies of the kinds that language models like to tell. */
function examples(ball: BallMessage): [name: string, text: string][] {
  const other = getTeam(ball.battingTeamId).players.find((player) => player.name !== ball.batter)!;
  return [
    ["The truth", ball.commentary!],
    ["A milestone", `${ball.batter} brings up a brilliant fifty!`],
    ["A wrong number", `${ball.batter} runs ${ball.runs + 2}.`],
    ["The wrong player", `${other.name} plays it to the fielder.`],
    ["An injury", `${ball.bowler} bowls through the pain of a sore shoulder.`],
    ["In Hindi", `${ball.batter} का शानदार शतक!`],
  ];
}

export function CheckerTest({ latest, refused }: { latest: BallMessage; refused: RefusedLine[] }) {
  // The ball stays the same while someone is typing about it.
  const [ball, setBall] = useState(latest);
  const [text, setText] = useState("");
  const [verdict, setVerdict] = useState<LineVerdict | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const error = useRequestError();

  async function check(line: string) {
    setText(line);
    setIsBusy(true);
    error.clear();
    try {
      setVerdict(await api.checkLine(ball.seq, line));
    } catch (problem) {
      error.show(problem);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <TestPanel
      title="Be the AI"
      claim="Commentary may say only what is true of the ball. Try to get a lie past the check."
      how="The AI is given the facts of one ball and nothing else. Then the check reads its line word by word. A word must be on a list of harmless words, or name something that really happened on this ball, or be one of this ball's own names or numbers. If any word is not, fans never see the line. They get a plain one that is built from the data."
    >
      <div className="rounded-plate bg-plate p-3 text-sm">
        <p className="numeric">
          Ball {ball.ballNumber}: <b className="font-semibold">{ball.bowler}</b> to{" "}
          <b className="font-semibold">{ball.batter}</b>, {ball.label === "." ? "no run" : ball.label}
        </p>
        <p className="mt-1 text-dust">What fans read: “{ball.commentary}”</p>
        {latest.seq !== ball.seq && (
          <button
            className="mt-2 min-h-9 font-medium text-lamp underline underline-offset-4"
            onClick={() => {
              setBall(latest);
              setVerdict(null);
              setText("");
            }}
          >
            Use the latest ball
          </button>
        )}
      </div>
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void check(text);
        }}
      >
        <label className="grid gap-1 text-sm font-medium">
          Your line about this ball
          <input
            className="field"
            value={text}
            maxLength={300}
            autoComplete="off"
            onChange={(event) => {
              setText(event.target.value);
              setVerdict(null);
            }}
            placeholder="Write it in English or Hindi"
          />
        </label>
        <button className="btn" disabled={isBusy || error.isWaiting || !text.trim()}>
          Check it
        </button>
        <FormError message={error.text} />
      </form>
      <ul aria-label="Lines to try" className="flex flex-wrap gap-1.5">
        {examples(ball).map(([name, line]) => (
          <li key={name}>
            <button
              className="min-h-9 rounded-md bg-night px-2.5 text-sm ring-1 ring-line hover:bg-board disabled:text-dust"
              disabled={isBusy || error.isWaiting}
              onClick={() => void check(line)}
            >
              {name}
            </button>
          </li>
        ))}
      </ul>
      <p role="status" className="min-h-12 leading-snug">
        {verdict && (
          <>
            <b className={`font-board text-xl ${verdict.ok ? "text-lamp" : "text-cherry-light"}`}>
              {verdict.ok ? "Fans may read this." : "Refused."}
            </b>{" "}
            {verdict.ok ? "Every word is harmless, or true of this ball." : `Because ${verdict.problem}.`}
          </>
        )}
      </p>
      {refused.length > 0 && <RealRefusals lines={refused.slice(0, 5)} />}
    </TestPanel>
  );
}

function RealRefusals({ lines }: { lines: RefusedLine[] }) {
  return (
    <div>
      <h3 className="text-lg">Lines the real AI wrote, and nobody saw</h3>
      <ul className="mt-1 grid gap-2 text-sm">
        {lines.map((line) => (
          <li key={line.id} className="border-t border-line/60 pt-2">
            “{line.text}” <span className="text-dust">Because {line.problem}.</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
