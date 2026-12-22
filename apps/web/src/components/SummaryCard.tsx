import type { InningsSummaryMessage } from "@krikbuzz/shared";

export function SummaryCard({ summary }: { summary: InningsSummaryMessage }) {
  return (
    <section aria-labelledby="summary-title" className="mb-3 rounded-lg bg-pitch p-4 ring-1 ring-line">
      <h3 id="summary-title" className="text-lg text-lamp">
        {summary.innings === 1 ? "First innings" : "Last match"} in brief
        {summary.source === "ai" && (
          <span className="ml-2 rounded-sm border border-line px-1 font-sans text-xs font-normal text-dust">
            AI
          </span>
        )}
      </h3>
      <p className="mt-1">{summary.summary}</p>
      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-dust marker:text-lamp">
        {summary.highlights.map((highlight) => (
          <li key={highlight}>{highlight}</li>
        ))}
      </ul>
    </section>
  );
}
