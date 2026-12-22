/** Writes AI commentary for all four scripts into the cache. Safe to run again: it only fills gaps. */
import { createLlm } from "../ai";
import { AiCache } from "../ai/cache";
import { CommentaryService } from "../services/commentary";
import { consoleLog, setUpCli } from "./setup";

const { env, database } = await setUpCli();
const llm = createLlm(env, database.db, consoleLog);
let exitCode = 0;
if (!llm.isAvailable()) {
  console.error("Set GEMINI_API_KEY or GROQ_API_KEY first. Without a key the app uses template lines.");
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
    pauseMs: 4_000,
    onProgress: (done) => console.log(`${done} lines cached`),
  });
  console.log(`Finished: ${result.cached} of ${result.total} balls have AI commentary.`);
  if (result.cached < result.total) console.log("Run it again later to fill the rest.");
}
await database.close();
process.exit(exitCode);
