import type { Missed } from "../lib/feed";

/** Shown after a lost connection: the score of what was missed, and where to find it. */
export function CatchUpCard(props: { missed: Missed; isComplete: boolean; onClose(): void }) {
  const { missed, isComplete, onClose } = props;
  const count = (number: number, word: string) => `${number} ${word}${number === 1 ? "" : "s"}`;
  return (
    <section
      role="status"
      className="mb-2 flex items-center gap-3 rounded-2xl bg-lamp px-3 py-2.5 text-night"
    >
      <p className="numeric flex-1 leading-snug">
        <b className="block font-board text-xl leading-tight font-extrabold">
          You missed {count(missed.balls, "ball")}
        </b>
        {count(missed.runs, "run")}, {count(missed.wickets, "wicket")}.{" "}
        {isComplete ? "Every ball is below, in order." : "The latest ones are below, in order."}
      </p>
      <button className="min-h-11 rounded-2xl bg-night px-4 font-semibold text-chalk" onClick={onClose}>
        Got it
      </button>
    </section>
  );
}
