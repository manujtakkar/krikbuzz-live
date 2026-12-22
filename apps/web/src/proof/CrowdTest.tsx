import { useState } from "react";
import { api } from "../lib/api";
import { TestFan } from "./testFan";
import { TestPanel, useTest, VerdictLine } from "./TestPanel";
import { clockAhead, judgeCrowd } from "./verdicts";

const FANS = 50;
const BALLS = 5;
const NOBODY = Array<number>(FANS).fill(0);

export function CrowdTest({ lastSeq }: { lastSeq: number }) {
  /** How often each fan's dot has lit up: once on getting in, then with every ball. */
  const [flashes, setFlashes] = useState(NOBODY);
  const inside = flashes.filter((count) => count > 0).length;
  const { isRunning, verdict, start } = useTest(async () => {
    setFlashes(NOBODY);
    const sentAt = Date.now();
    const clock = clockAhead((await api.status()).now, sentAt, Date.now());
    const flash = (fan: number) =>
      setFlashes((old) => old.map((count, index) => (index === fan ? count + 1 : count)));
    const fans = Array.from({ length: FANS }, (_, index) => new TestFan(lastSeq, () => flash(index)));
    try {
      await Promise.all(fans.map((fan) => fan.until(() => fan.caughtUpAt !== null)));
      const first = Math.max(...fans.map((fan) => fan.caughtUpAt!)) + 1;
      const last = first + BALLS - 1;
      const hasLast = (fan: TestFan) => (fan.balls.at(-1)?.seq ?? 0) >= last;
      await Promise.all(fans.map((fan) => fan.until(() => hasLast(fan))));
      const result = judgeCrowd(
        fans.map((fan) => fan.balls),
        first,
        last,
        clock,
      );
      const { delivered, expected, isInOrder, spreadMs, slowestMs } = result;
      return {
        isGood: delivered === expected && isInOrder && slowestMs < 1_000,
        text: `${delivered} of ${expected} deliveries arrived${isInOrder ? ", in order" : ""}. The last fan had each ball at most ${spreadMs} ms after the first. The slowest delivery took about ${Math.max(0, Math.round(slowestMs))} ms from the server to this screen.`,
      };
    } finally {
      for (const fan of fans) fan.close();
    }
  });

  return (
    <TestPanel
      title="Fill the ground"
      claim={`${FANS} connections at once, and every ball reaches all of them within a second.`}
      how="The server writes a ball to the database, turns it into text once, and hands the same text to every connection. When there is more than one server, Redis carries the ball between them. Your browser opens all fifty connections itself. It may open only one at a time, so on a slow network the ground takes a moment to fill."
    >
      <button className="btn" disabled={isRunning} onClick={() => void start()}>
        {!isRunning
          ? `Send in ${FANS} fans`
          : inside < FANS
            ? `${inside} of ${FANS} fans are in…`
            : `Watching ${BALLS} balls…`}
      </button>
      <div aria-hidden="true" className="grid grid-cols-[repeat(25,minmax(0,1fr))] gap-1">
        {flashes.map((count, index) => (
          // The key changes with every flash, so the animation starts again.
          <span
            key={`${index}-${count}`}
            className={`aspect-square rounded-full ${count > 0 ? "flash bg-board" : "bg-plate"}`}
          />
        ))}
      </div>
      <VerdictLine verdict={verdict} />
    </TestPanel>
  );
}
