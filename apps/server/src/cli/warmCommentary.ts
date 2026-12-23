/** Writes AI commentary for every round of every match into the cache. Safe to run again: it only fills gaps. */
import { MATCHES } from "@krikbuzz/shared";
import { createLlm } from "../ai";
import { WARM_PAUSE_MS } from "../app";
import { MemoryRateLimiter } from "../infra/rateLimiter";
import { AiCache } from "../ai/cache";
import { GuardLog } from "../ai/guardLog";
import { everyRound } from "../services/ballSources";
import { CommentaryService } from "../services/commentary";
import { consoleLog, setUpCli } from "./setup";

const { env, database } = await setUpCli();
const llm = createLlm(env, database.db, new MemoryRateLimiter(), consoleLog);
let exitCode = 0;
if (!llm.isAvailable("commentary")) {
  console.error("Set GEMINI_API_KEY or GROQ_API_KEY, and set AI_DAILY_BUDGET above AI_RESERVED_PER_DAY.");
  exitCode = 1;
} else {
  const service = new CommentaryService({
    db: database.db,
    llm,
    cache: new AiCache(database.db),
    guard: new GuardLog(database.db, consoleLog),
    log: consoleLog,
    publish: async () => {},
  });
  const rounds = everyRound(MATCHES.map(({ id }) => ({ id, round: 1 })));
  const result = await service.warm(rounds, { pauseMs: WARM_PAUSE_MS });
  console.log(`Finished: ${result.stored} of ${result.total} lines are written by AI.`);
  if (result.stored < result.total) console.log("Run it again later to fill the rest.");
}
await database.close();
process.exit(exitCode);
