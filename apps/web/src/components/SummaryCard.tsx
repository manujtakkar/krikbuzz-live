import type { InningsSummaryMessage } from "@krikbuzz/shared";

/** A summary with its three highlights. It can be folded away, so it never hides the live balls. */
export function SummaryCard(props: {
  summary: InningsSummaryMessage;
  /** The match on screen now. An older summary is about the last one. */
  round: number;
  isOpen?: boolean;
}) {
  const { summary, round, isOpen = true } = props;
  const about = summary.innings === 1 ? "First innings" : summary.round === round ? "Match" : "Last match";
  return (
    <details open={isOpen} className="group rounded-2xl bg-pitch ring-1 ring-line">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-2xl px-4 font-board text-lg font-bold text-lamp [&::-webkit-details-marker]:hidden">
        {about} in brief
        {summary.source === "ai" && (
          <span className="rounded-sm border border-line px-1 font-sans text-xs font-normal text-dust">
            AI
          </span>
        )}
        <span aria-hidden="true" className="ml-auto text-dust transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="px-4 pb-4">
        <p>{summary.summary}</p>
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-dust marker:text-lamp">
          {summary.highlights.map((highlight) => (
            <li key={highlight}>{highlight}</li>
          ))}
        </ul>
      </div>
    </details>
  );
}
