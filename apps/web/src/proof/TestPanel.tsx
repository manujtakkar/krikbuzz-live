import { useState } from "react";

export interface Verdict {
  isGood: boolean;
  text: string;
}

/** Runs one test at a time, and keeps its verdict or its error. */
export function useTest(run: () => Promise<Verdict | null>) {
  const [isRunning, setIsRunning] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  async function start() {
    setIsRunning(true);
    setVerdict(null);
    try {
      setVerdict(await run());
    } catch (error) {
      setVerdict({ isGood: false, text: error instanceof Error ? error.message : "The test could not run." });
    } finally {
      setIsRunning(false);
    }
  }
  return { isRunning, verdict, start };
}

export function TestPanel(props: { title: string; claim: string; how: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-lg bg-pitch p-4 ring-1 ring-line lg:p-5">
      <h2 className="text-2xl leading-tight">{props.title}</h2>
      <p className="mt-1 text-dust">{props.claim}</p>
      <div className="mt-4 grid flex-1 content-start gap-3">{props.children}</div>
      <details className="group mt-4 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-medium text-lamp">How it works</summary>
        <p className="mt-1 text-sm">{props.how}</p>
      </details>
    </section>
  );
}

export function VerdictLine({ verdict }: { verdict: Verdict | null }) {
  return (
    <p role="status" className="numeric min-h-12 leading-snug">
      {verdict && (
        <>
          <b className={`font-board text-xl ${verdict.isGood ? "text-lamp" : "text-cherry-light"}`}>
            {verdict.isGood ? "Passed." : "Not passed."}
          </b>{" "}
          {verdict.text}
        </>
      )}
    </p>
  );
}

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
