import { useState } from "react";
import { TestFan } from "./testFan";
import { TestPanel, useTest, VerdictLine, wait } from "./TestPanel";
import { checkOrder } from "./verdicts";

const SECONDS_OFFLINE = 8;

interface Picture {
  /** What the connection is doing now. */
  text: string;
  before: number[];
  replayed: number[];
  live: number[];
}

export function ReconnectTest({ lastSeq }: { lastSeq: number }) {
  const [picture, setPicture] = useState<Picture | null>(null);
  const { isRunning, verdict, start } = useTest(async () => {
    const show = (changes: Partial<Picture>) => setPicture((old) => ({ ...old!, ...changes }));
    setPicture({ text: "Connected. Waiting for a ball…", before: [], replayed: [], live: [] });

    const first = new TestFan(lastSeq);
    await first.until(() => first.balls.length >= 2);
    first.close();
    const lastSeen = first.balls.at(-1)!.seq;
    for (let left = SECONDS_OFFLINE; left > 0; left--) {
      show({
        text: `Connection cut. The match goes on without you: ${left} s`,
        before: first.balls.slice(-2).map((ball) => ball.seq),
      });
      await wait(1_000);
    }

    show({ text: "Connecting again…" });
    const second = new TestFan(lastSeen);
    await second.until(
      () => second.caughtUpAt !== null && (second.balls.at(-1)?.seq ?? 0) > second.caughtUpAt,
    );
    second.close();
    const caughtUpAt = second.caughtUpAt!;
    const replayed = second.balls.filter((ball) => ball.seq <= caughtUpAt);
    const live = second.balls.filter((ball) => ball.seq > caughtUpAt);
    show({
      text: "Connected again.",
      replayed: replayed.map((ball) => ball.seq),
      live: live.map((ball) => ball.seq),
    });

    const all = second.balls.map((ball) => ball.seq);
    const { missing, repeated, isInOrder } = checkOrder(all, lastSeen + 1, all.at(-1)!);
    const took = (replayed.at(-1)?.arrivedAt ?? second.openedAt) - second.openedAt;
    return {
      isGood: missing === 0 && repeated === 0 && isInOrder,
      text: `${replayed.length} balls were bowled while you were away. All came back ${isInOrder ? "in order" : "out of order"}, ${took} ms after the connection opened: ${missing} missing, ${repeated} repeated.`,
    };
  });

  return (
    <TestPanel
      title="Lose the network"
      claim="A fan who drops off gets every missed ball, in order, before anything new."
      how="Every ball has a number that never restarts. On reconnecting, the app sends the last number it has. The server sends every ball after that number, from memory or from the database, and holds back new balls until the fan has caught up."
    >
      <button className="btn" disabled={isRunning} onClick={() => void start()}>
        {isRunning ? "Running…" : `Cut my connection for ${SECONDS_OFFLINE} seconds`}
      </button>
      {picture && (
        <div className="grid gap-2">
          <p className="text-sm">{picture.text}</p>
          <ol className="numeric flex flex-wrap gap-1.5" aria-label="Balls by number">
            <Balls seqs={picture.before} name="before the cut" look="bg-plate text-dust" />
            <Balls seqs={picture.replayed} name="replayed" look="bg-lamp text-night" />
            <Balls seqs={picture.live} name="live again" look="bg-board text-chalk" />
          </ol>
        </div>
      )}
      <VerdictLine verdict={verdict} />
    </TestPanel>
  );
}

function Balls({ seqs, name, look }: { seqs: number[]; name: string; look: string }) {
  return seqs.map((seq) => (
    <li key={seq} className={`rounded-plate px-2 py-1 text-center leading-tight ${look}`}>
      <span className="block font-board text-lg font-bold">{seq}</span>
      <span className="text-xs">{name}</span>
    </li>
  ));
}
