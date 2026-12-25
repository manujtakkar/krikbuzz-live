import { describeRecord, type MatchRecord } from "@krikbuzz/shared";

const link = "text-chalk underline underline-offset-2";

/** Says that a real match is played again here, and where its balls come from. The license asks for the credit. */
export function ReplayNote({ record }: { record: MatchRecord }) {
  return (
    <p className="mb-2 px-1 text-sm leading-snug text-dust">
      Replay of a real match: {describeRecord(record)}. Data:{" "}
      <a className={link} href="https://cricsheet.org" target="_blank" rel="noreferrer">
        Cricsheet
      </a>
      ,{" "}
      <a
        className={link}
        href="https://opendatacommons.org/licenses/by/1-0/"
        target="_blank"
        rel="noreferrer"
      >
        ODC Attribution License
      </a>
      . The path of the ball is our drawing.
    </p>
  );
}

/** Says that the players of the demo match are real and its balls are not. */
export function SimulationNote() {
  return (
    <p className="mb-2 px-1 text-sm leading-snug text-dust">
      Simulated match. The players are real, the balls are not.
    </p>
  );
}
