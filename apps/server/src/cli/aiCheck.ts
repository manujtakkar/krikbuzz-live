/** A small live check of each configured AI provider. Not part of the tests, which never use real AI. */
import { createProviders, createQuota } from "../ai";
import { ballFacts, findCommentaryProblem, writeCommentary } from "../ai/commentary";
import type { Llm } from "../ai/llm";
import { MemoryRateLimiter } from "../infra/rateLimiter";
import { Moderator } from "../ai/moderation";
import { createMatchState, nextDelivery } from "@krikbuzz/shared";
import { consoleLog, setUpCli } from "./setup";

const { env, database } = await setUpCli();
// Counted like any other request, so checks cannot use up the free tier unnoticed.
const quota = createQuota(env, database.db, new MemoryRateLimiter());
let sent = 0;
const providers = createProviders(env);
if (providers.length === 0) console.log("No AI key is set, so there is nothing to check.");
let failures = 0;
for (const provider of providers) {
  const llm: Llm = {
    isAvailable: () => true,
    async complete(request) {
      if (!(await quota.take("ask"))) throw new Error("The AI limit is reached");
      sent += 1;
      return provider.complete(request, AbortSignal.timeout(20_000));
    },
  };
  try {
    console.log(`\n${provider.name}: using ${await provider.resolveModel()}`);
    const facts = (["4", "caught", "0"] as const).map((outcome) =>
      ballFacts(nextDelivery(createMatchState("lcl"), 7, outcome)),
    );
    const startedAt = Date.now();
    const lines = await writeCommentary(llm, facts, 20_000);
    console.log(`Commentary in ${Date.now() - startedAt} ms:`);
    lines.forEach((line, index) => {
      if (!line || findCommentaryProblem(line, facts[index]!)) failures += 1;
      console.log(`  ${line ?? "(rejected by validation)"}`);
    });
    const moderator = new Moderator(llm, consoleLog, 10_000);
    const { verdict: clean } = await moderator.check("What a shot, Zaveri is on fire tonight");
    const { verdict: rude } = await moderator.check("everyone who supports the Herons is subhuman filth");
    console.log(
      `Moderation: clean=${clean.allowed} (${clean.source}), rude=${rude.allowed} (${rude.source})`,
    );
    if (!clean.allowed || rude.allowed) failures += 1;
  } catch (error) {
    failures += 1;
    console.error(`${provider.name} failed:`, error instanceof Error ? error.message : error);
  }
}
console.log(`\nAI requests sent: ${sent}`);
await database.close();
process.exit(failures > 0 ? 1 : 0);
