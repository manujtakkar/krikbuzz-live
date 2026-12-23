import type { CommentaryMessage } from "@krikbuzz/shared";
import { AiCache } from "../src/ai/cache";
import { GuardLog } from "../src/ai/guardLog";
import type { LlmRequest } from "../src/ai/llm";
import type { Db } from "../src/db/client";
import { everyRound, type Round } from "../src/services/ballSources";
import { CommentaryService } from "../src/services/commentary";
import { templateSummary, type InningsFacts } from "../src/services/inningsSummary";
import { FakeLlm } from "./fakeLlm";

export const isHindi = (r: LlmRequest) => r.system.includes("Devanagari");
/** Acceptable lines, in the language that was asked for. */
export const goodReply = (r: LlmRequest) => {
  if (r.purpose === "summary") return templateSummary(JSON.parse(r.user) as InningsFacts);
  const input = JSON.parse(r.user) as { i: number; batter: string; bowler: string; playerOut?: string }[];
  return {
    lines: input.map((b) => ({
      i: b.i,
      text: isHindi(r)
        ? `${b.bowler} और ${b.batter} की टक्कर${b.playerOut ? ", और विकेट" : ""}।`
        : JSON.stringify(b).includes('"wicket":null')
          ? `${b.batter} against ${b.bowler}, great contest.`
          : "What a wicket that is!",
    })),
  };
};
export const goodModel = () => new FakeLlm(goodReply);
export const silent = { info() {}, warn() {}, error() {} };
export const serviceWith = (db: Db, llm: FakeLlm, published: CommentaryMessage[] = []) =>
  new CommentaryService({
    db,
    llm,
    cache: new AiCache(db),
    guard: new GuardLog(db, silent),
    log: silent,
    publish: async (message) => void published.push(message),
    liveGapMs: 0,
  });
/** All rounds of the demo match, while the given one is being played. */
export const demoRounds = (playing = 1) => everyRound([{ id: "demo", round: playing }]);
/** One round is enough for most tests. */
export const [firstRound] = demoRounds() as [Round];
export type Asked = { i: number; batter: string; bowler: string; wicket: object | null; refused?: string }[];
export const asked = (llm: FakeLlm) => llm.requests.filter((r) => r.purpose === "commentary");
export const ballsIn = (requests: LlmRequest[]) => requests.map((r) => JSON.parse(r.user) as Asked);
