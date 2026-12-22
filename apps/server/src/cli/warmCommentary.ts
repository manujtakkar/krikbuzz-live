/** Writes AI commentary for all four scripts into the cache. Safe to run again: it only fills gaps. */
import { createLlm } from "../ai";
import { WARM_PAUSE_MS } from "../app";
import { MemoryRateLimiter } from "../infra/rateLimiter";
import { AiCache } from "../ai/cache";
import { GuardLog } from "../ai/guardLog";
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
  const result = await service.warm({
    pauseMs: WARM_PAUSE_MS,
    onProgress: (stored, total) => console.log(`${stored} of ${total} lines so far`),
  });
  console.log(`Finished: ${result.stored} of ${result.total} lines are written by AI.`);
  if (result.stored < result.total) console.log("Run it again later to fill the rest.");
}
await database.close();
process.exit(exitCode);
