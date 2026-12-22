/** Writes AI commentary for all four scripts into the cache. Safe to run again: it only fills gaps. */
import { createLlm } from "../ai";
import { WARM_PAUSE_MS } from "../app";
import { MemoryRateLimiter } from "../infra/rateLimiter";
import { AiCache } from "../ai/cache";
import { CommentaryService } from "../services/commentary";
import { consoleLog, setUpCli } from "./setup";

const { env, database } = await setUpCli();
const llm = createLlm(env, database.db, new MemoryRateLimiter(), consoleLog);
let exitCode = 0;
if (!llm.isAvailable("commentary")) {
  console.error("Set GEMINI_API_KEY or GROQ_API_KEY, and set AI_DAILY_BUDGET above AI_RESERVED_PER_DAY.");
  exitCode = 1;
} else {
  const cache = new AiCache(database.db);
  const service = new CommentaryService({
    db: database.db,
    llm,
    cache,
    log: consoleLog,
    publish: async () => {},
  });
  const result = await service.warm({
    pauseMs: WARM_PAUSE_MS,
    onProgress: (done) => console.log(`${done} lines cached`),
  });
  console.log(`Finished: ${result.cached} of ${result.total} balls have AI commentary.`);
  if (result.cached < result.total) console.log("Run it again later to fill the rest.");
}
await database.close();
process.exit(exitCode);
