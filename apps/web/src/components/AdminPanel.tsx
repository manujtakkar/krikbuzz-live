import { useState } from "react";
import type { ForcedOutcome } from "@krikbuzz/shared";
import { api } from "../lib/api";
import { MATCH } from "../lib/currentMatch";
import { FormError, useRequestError } from "./Notice";

const NEXT_BALL: { label: string; outcome?: ForcedOutcome } = { label: "Next ball" };
/** What an admin can make happen. In a real match every ball is already known. */
const OUTCOMES = [
  NEXT_BALL,
  { label: "Dot", outcome: "0" },
  { label: "1", outcome: "1" },
  { label: "4", outcome: "4" },
  { label: "6", outcome: "6" },
  { label: "Wicket", outcome: "wicket" },
  { label: "Wide", outcome: "wide" },
  { label: "No-ball", outcome: "noball" },
] satisfies (typeof NEXT_BALL)[];

/** Hidden from fans here, and refused for fans by the server. */
export function AdminPanel() {
  const [isBusy, setIsBusy] = useState(false);
  const error = useRequestError();

  async function bowl(outcome?: ForcedOutcome) {
    setIsBusy(true);
    error.clear();
    try {
      await api.simulate({ outcome });
    } catch (problem) {
      error.show(problem);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <section aria-labelledby="admin-title" className="mb-3 rounded-2xl border border-dashed border-lamp p-3">
      <h3 id="admin-title" className="text-lg">
        Bowl a ball now (admin)
      </h3>
      <div className="mt-2 flex flex-wrap gap-2">
        {(MATCH.record ? [NEXT_BALL] : OUTCOMES).map(({ label, outcome }) => (
          <button key={label} className="btn btn-quiet" disabled={isBusy} onClick={() => void bowl(outcome)}>
            {label}
          </button>
        ))}
      </div>
      <FormError message={error.text} />
    </section>
  );
}
