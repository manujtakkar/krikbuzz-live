import { Unzip, UnzipInflate } from "fflate";
import { eq, inArray, sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import type { Db } from "../db/client";
import { gameLines, games, people, statFiles } from "../db/schema";
import type { Lease } from "../infra/lease";
import { COMPETITIONS, readSheet, RECENT_FILE, type ReadGame } from "./sheet";

const ADDRESS = "https://cricsheet.org/downloads/";
const HOUR_MS = 60 * 60_000;
/** Cricsheet adds matches a day or two after they are played. */
const RECENT_MS = 12 * HOUR_MS;
/** Old files are corrected now and then. */
const FULL_MS = 30 * 24 * HOUR_MS;
const BATCH = 25;
const MAX_FILE = 20_000_000;
const TIMEOUT_MS = 10 * 60_000;

const textOf = new TextDecoder();
/** Lets the balls of our own matches go first. */
const breathe = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Reads the open files of Cricsheet into our own tables. One small piece at a time, to save memory. */
export class StatsImporter {
  private isStopped = false;

  constructor(
    private readonly db: Db,
    private readonly log: Pick<FastifyBaseLogger, "info" | "warn">,
    private readonly load: typeof fetch = fetch,
  ) {}

  stop(): void {
    this.isStopped = true;
  }

  /** Reads what is missing or old. True when something was read. */
  async run(lease?: Lease, now = Date.now()): Promise<boolean> {
    const files = new Map((await this.db.select().from(statFiles)).map((file) => [file.name, file.readAt]));
    const isOld = (name: string, maxAge: number) => now - (files.get(name) ?? -Infinity) >= maxAge;
    const wanted = COMPETITIONS.map(({ file }) => file).filter((file) => isOld(file, FULL_MS));
    if (isOld(RECENT_FILE, RECENT_MS)) wanted.push(RECENT_FILE);
    let hasNews = false;
    for (const file of wanted) {
      if (this.isStopped || (lease && !(await lease.hold()))) break;
      try {
        const count = await this.readFile(file, lease);
        const row = { readAt: now, games: count };
        await this.db
          .insert(statFiles)
          .values({ name: file, ...row })
          .onConflictDoUpdate({ target: statFiles.name, set: row });
        hasNews = true;
        this.log.info({ file, games: count }, "Read a file of Cricsheet");
      } catch (error) {
        this.log.warn({ err: error, file }, "Could not read a file of Cricsheet");
      }
    }
    return hasNews;
  }

  private async readFile(file: string, lease?: Lease): Promise<number> {
    const response = await this.load(ADDRESS + file, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok || !response.body) throw new Error(`Cricsheet answered ${response.status}`);

    const ready: ReadGame[] = [];
    let count = 0;
    let problem: Error | null = null;
    const unzip = new Unzip((entry) => {
      const id = /^([\w-]+)\.json$/.exec(entry.name)?.[1];
      if (!id) return;
      const parts: Uint8Array[] = [];
      let size = 0;
      entry.ondata = (error, part, isLast) => {
        if (error) problem = error;
        size += part.length;
        if (size > MAX_FILE) problem = new Error(`${entry.name} is too large`);
        if (problem) return;
        parts.push(part);
        if (!isLast) return;
        try {
          const game = readSheet(id, textOf.decode(Buffer.concat(parts)));
          if (game) ready.push(game);
        } catch {
          // One damaged match is no reason to miss the others.
          this.log.warn({ file, id }, "Skipped a match that could not be read");
        }
      };
      entry.start();
    });
    unzip.register(UnzipInflate);

    const store = async () => {
      while (ready.length > 0) {
        const batch = ready.splice(0, BATCH);
        await storeGames(this.db, batch);
        count += batch.length;
        await breathe();
      }
      await lease?.hold();
    };
    const reader = response.body.getReader();
    while (!this.isStopped) {
      const { done, value } = await reader.read();
      // Small steps, so that no step holds up the server.
      for (let at = 0; value && at < value.length; at += 32_768) {
        unzip.push(value.subarray(at, at + 32_768));
        if (problem) throw problem;
        if (ready.length >= BATCH) await store();
        else await breathe();
      }
      if (!done) continue;
      unzip.push(new Uint8Array(0), true);
      break;
    }
    if (this.isStopped) throw new Error("Stopped");
    await store();
    return count;
  }
}

export async function storeGames(db: Db, batch: ReadGame[]): Promise<void> {
  if (batch.length === 0) return;
  const ids = batch.map(({ game }) => game.id);
  const persons = new Map<string, ReadGame["people"][number]>();
  for (const person of batch.flatMap((each) => each.people)) {
    const known = persons.get(person.id);
    if (!known || known.lastPlayed <= person.lastPlayed) persons.set(person.id, person);
  }
  await db.transaction(async (tx) => {
    await tx.delete(games).where(inArray(games.id, ids));
    await tx.insert(games).values(batch.map(({ game }) => game));
    const lines = batch.flatMap((each) => each.lines);
    // Postgres takes at most 65,535 values in one statement.
    for (let at = 0; at < lines.length; at += 1_000)
      await tx.insert(gameLines).values(lines.slice(at, at + 1_000));
    if (persons.size > 0)
      await tx
        .insert(people)
        .values([...persons.values()])
        .onConflictDoUpdate({
          target: people.id,
          set: { name: sql`excluded.name`, team: sql`excluded.team`, lastPlayed: sql`excluded.last_played` },
          setWhere: sql`excluded.last_played >= ${people.lastPlayed}`,
        });
  });
}

export const hasStats = async (db: Db): Promise<boolean> =>
  (await db.select({ id: games.id }).from(games).where(eq(games.isTie, false)).limit(1)).length > 0;
