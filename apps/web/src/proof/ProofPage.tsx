import { Logo } from "../components/Logo";
import { useEffect, useState } from "react";
import type { StatusReport } from "@krikbuzz/shared";
import { api } from "../lib/api";
import { matchFeed } from "../lib/matchFeed";
import { useStore } from "../lib/store";
import { CheckerTest } from "./CheckerTest";
import { CrowdTest } from "./CrowdTest";
import { PredictionTest } from "./PredictionTest";
import { ReconnectTest } from "./ReconnectTest";

/** Every promise this app makes, as a button that anyone can press. */
export default function ProofPage() {
  const { feed } = useStore(matchFeed);
  const status = useStatus();
  useEffect(() => {
    document.title = "Test it yourself, Krikbuzz Live";
    return matchFeed.start();
  }, []);
  const latest = feed.balls.findLast((ball) => ball.commentary !== null);

  return (
    <div className="mx-auto max-w-6xl px-3 pb-12 lg:px-6">
      <header className="flex items-center justify-between gap-3 py-3 lg:py-5">
        <p className="loud text-xl leading-none lg:text-3xl">
          <Logo markClass="size-8 lg:size-11" />
        </p>
        <a href="/" className="btn btn-quiet shrink-0 whitespace-nowrap">
          Back<span className="max-sm:sr-only"> to the match</span>
        </a>
      </header>
      <main>
        <h1 className="loud text-4xl leading-none lg:text-6xl">Test it yourself</h1>
        <p className="mt-2 max-w-2xl text-lg text-dust">
          Do not take our word for it. Each button runs against the live server, from your own device.
        </p>
        <Numbers status={status} />
        {latest && feed.snapshot ? (
          <div className="mt-6 grid items-start gap-4 lg:grid-cols-2">
            <ReconnectTest lastSeq={latest.seq} />
            <CrowdTest lastSeq={latest.seq} />
            <CheckerTest latest={latest} refused={status?.ai.latest ?? []} />
            <PredictionTest state={feed.snapshot.state} />
          </div>
        ) : (
          <p className="py-10 text-center text-dust">Connecting to the match…</p>
        )}
        <p className="mt-8 max-w-2xl text-dust">
          Fans never log in: a guest account is made on the first tap. To test sign-up, login and the admin
          role yourself, open the{" "}
          <a href="/account" className="font-semibold text-chalk underline underline-offset-4">
            accounts page
          </a>
          .
        </p>
      </main>
    </div>
  );
}

function useStatus(): StatusReport | null {
  const [status, setStatus] = useState<StatusReport | null>(null);
  useEffect(() => {
    const load = () => {
      if (document.visibilityState === "visible") api.status().then(setStatus, () => {});
    };
    load();
    const timer = setInterval(load, 3_000);
    return () => clearInterval(timer);
  }, []);
  return status;
}

/** What the server says about itself right now. */
function Numbers({ status }: { status: StatusReport | null }) {
  const ms = (value: number | null | undefined) => (value == null ? "–" : `${value} ms`);
  const figures: [name: string, value: string][] = [
    ["Fans watching", String(status?.watching ?? "–")],
    ["Ball to every fan, usually", ms(status?.delivery.medianMs)],
    [`Slowest of the last ${status?.delivery.balls ?? 200}`, ms(status?.delivery.maxMs)],
    ["Balls bowled so far", status ? status.lastBall.seq.toLocaleString("en-IN") : "–"],
    ["AI requests today", status ? `${status.ai.requestsToday} of ${status.ai.dailyLimit}` : "–"],
    ["AI lines refused", status ? `${status.ai.refused} of ${status.ai.refused + status.ai.accepted}` : "–"],
  ];
  return (
    <dl
      aria-label="The server, right now"
      className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
    >
      {figures.map(([name, value]) => (
        <div key={name} className="flex flex-col-reverse justify-end rounded-lg bg-board-dark p-3">
          <dt className="text-sm leading-tight text-dust">{name}</dt>
          <dd className="text-xl leading-tight font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
