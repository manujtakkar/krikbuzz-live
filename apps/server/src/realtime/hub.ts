import { randomUUID } from "node:crypto";
import { setImmediate as nextTurn } from "node:timers/promises";
import type { WebSocket } from "ws";
import {
  Allowance,
  REACTIONS_PER_SECOND,
  scoreOf,
  withCommentary,
  type BallMessage,
  type CommentaryMessage,
  type ErrorMessage,
  type ScoresMessage,
} from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { HttpError } from "../errors";
import type { BusMessage, EventBus } from "../infra/bus";
import type { Logger } from "../logger";
import { toFrame, type BallHistory } from "../services/history";
import {
  getBallsAfter,
  getMatch,
  listMatches,
  replayFrom,
  toStateMessage,
  type MatchRow,
} from "../services/matches";
import { Crowd } from "./crowd";
import { DeliveryTimes } from "./deliveryTimes";
import { readFanMessage } from "./fanMessages";
import { Reactions } from "./reactions";

/** Balls kept in memory per match, so a mass reconnect does not reach the database. */
const RING_SIZE = 1_000;
const REPLAY_CHUNK = 200;
/** A socket this far behind is dropped. It reconnects with `since` and misses nothing. */
const MAX_BUFFERED_BYTES = 1_000_000;
const MAX_BUFFERED_FRAMES = 5_000;
/** One fan can wave about six placards a second. */
const MIN_WAVE_GAP_MS = 150;
/** Reactions go out to this many fans at a time. Then a ball that has come meanwhile goes first. */
const REACTIONS_PORTION = 500;

export interface HubOptions {
  pingMs?: number;
  /** How often to look in the database for balls the bus never delivered. */
  sweepMs?: number;
  /** Quiet time after which that check runs. A little more than the time between two balls. */
  quietMs?: (matchId: string) => number;
  /** How often the size of the crowd, its placards and its reactions are sent. */
  crowdMs?: number;
  /** How often every fan gets the scores of all matches. */
  scoresMs?: number;
  /** Above this, new sockets are turned away, so a full server never fails the fans it has. */
  maxSockets?: number;
}

/** A message that has already been turned into JSON. Only balls have a seq. */
interface Frame {
  seq: number | null;
  json: string;
}

interface Client {
  socket: WebSocket;
  /** While replaying, live frames wait in `buffer` so they arrive after the missed balls. */
  mode: "replay" | "live";
  buffer: Frame[];
  lastSentSeq: number;
  isAlive: boolean;
  waves: Allowance;
  reactions: Allowance;
}

/** All sockets on this instance that watch one match. */
class Room {
  readonly clients = new Set<Client>();
  readonly crowd: Crowd;
  readonly reactions: Reactions;
  readonly deliveryTimes = new DeliveryTimes();
  /** The newest balls, contiguous and oldest first. */
  private ring: Frame[] = [];
  private lastSeq = 0;
  private lastBusBallAt = Date.now();
  /** Messages are handled one at a time, so filling a gap can never reorder them. */
  private queue: Promise<void> = Promise.resolve();
  private stateCache: { forSeq: number; value: Promise<{ json: string; match: MatchRow }> } | undefined;

  constructor(
    readonly matchId: string,
    private readonly db: Db,
    private readonly history: BallHistory,
    private readonly log: Logger,
    instanceId: string,
    crowdMs: number,
  ) {
    this.crowd = new Crowd(matchId, instanceId);
    this.reactions = new Reactions(matchId, (news) => void this.broadcastFun(JSON.stringify(news)), crowdMs);
  }

  /** Loads the newest balls. Runs after subscribing, so nothing is missed in between. */
  async load(): Promise<void> {
    const { lastSeq } = await getMatch(this.db, this.matchId);
    this.lastSeq = Math.max(0, lastSeq - RING_SIZE);
    await this.catchUp();
  }

  receive(message: BusMessage): void {
    // Reactions never stand in the same queue as the balls.
    if (message.type === "reactions_part") return this.reactions.merge(message);
    if (message.type === "ball") this.lastBusBallAt = Date.now();
    this.enqueue(async () => {
      if (message.type === "crowd_part") {
        const news = this.crowd.merge(message);
        if (news) this.broadcast({ seq: null, json: JSON.stringify(news) });
        return;
      }
      if (message.type !== "ball") {
        if (message.type === "commentary") this.addCommentaryToRing(message);
        this.broadcast({ seq: null, json: JSON.stringify(message) });
        return;
      }
      // A jump in seq means the bus lost or reordered a message. Read the missing balls first.
      if (message.seq > this.lastSeq + 1) await this.catchUp(message.seq);
      if (message.seq === this.lastSeq + 1) this.addBall(message);
    });
  }

  /**
   * Finds balls whose bus message never came, including the newest one. Only the bus resets the
   * quiet time, so while the bus is down every sweep looks in the database.
   */
  sweep(quietMs: number): void {
    if (this.clients.size === 0 || Date.now() - this.lastBusBallAt < quietMs) return;
    this.enqueue(() => this.catchUp());
  }

  /**
   * The current snapshot, already serialised. Many sockets connecting between two balls share one
   * database read.
   */
  state(): Promise<{ json: string; match: MatchRow }> {
    if (this.stateCache?.forSeq !== this.lastSeq) {
      const value = getMatch(this.db, this.matchId).then((match) => ({
        json: JSON.stringify(toStateMessage(match)),
        match,
      }));
      this.stateCache = { forSeq: this.lastSeq, value };
      value.catch(() => (this.stateCache = undefined));
    }
    return this.stateCache.value;
  }

  /** The next chunk of balls after `since`: from memory when possible, otherwise from Postgres. */
  async ballsAfter(since: number): Promise<Frame[]> {
    const first = this.ring[0]?.seq;
    if (first == null || since < first - 1) return this.history.after(this.matchId, since);
    const start = since - first + 1;
    return this.ring.slice(start, start + REPLAY_CHUNK);
  }

  private enqueue(task: () => Promise<void>): void {
    this.queue = this.queue.then(task).catch((error: unknown) => {
      // The next ball or sweep tries the same gap again, so nothing is skipped.
      this.log.error({ err: error, matchId: this.matchId }, "Could not process a live message");
    });
  }

  /** Reads and delivers every stored ball after `lastSeq`, up to but not including `before`. */
  private async catchUp(before?: number): Promise<void> {
    for (;;) {
      const missed = await getBallsAfter(this.db, this.matchId, this.lastSeq, { before });
      if (missed.length === 0) return;
      for (const ball of missed) this.addBall(ball);
    }
  }

  private addBall(ball: BallMessage): void {
    const frame = toFrame(ball);
    this.lastSeq = ball.seq;
    this.ring.push(frame);
    if (this.ring.length > RING_SIZE) this.ring.shift();
    if (this.clients.size === 0) return;
    this.broadcast(frame);
    this.deliveryTimes.add(Date.now() - ball.ts);
  }

  private addCommentaryToRing(message: CommentaryMessage): void {
    const frame = this.ring[message.ballSeq - (this.ring[0]?.seq ?? 0)];
    if (frame?.seq !== message.ballSeq) return;
    frame.json = JSON.stringify(withCommentary(JSON.parse(frame.json) as BallMessage, message));
  }

  broadcast(frame: Frame): void {
    for (const client of this.clients) {
      if (client.mode === "live") this.sendLive(client, frame);
      else if (client.buffer.length < MAX_BUFFERED_FRAMES) client.buffer.push(frame);
      else client.socket.terminate();
    }
  }

  /**
   * For news that is only fun. A fan who is still catching up, or whose connection is slow, goes without
   * it. It goes out in portions, so with many fans a ball never has to wait until all of them have it.
   */
  private async broadcastFun(json: string): Promise<void> {
    let sent = 0;
    for (const { mode, socket } of this.clients) {
      if (mode !== "live" || socket.bufferedAmount > 0) continue;
      socket.send(json);
      if (++sent % REACTIONS_PORTION === 0) await nextTurn();
    }
  }

  private sendLive(client: Client, frame: Frame): void {
    if (client.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      client.socket.terminate();
      return;
    }
    if (frame.seq !== null) {
      if (frame.seq <= client.lastSentSeq) return;
      if (frame.seq > client.lastSentSeq + 1) {
        // This socket missed something. Send it through replay again before it sees this ball.
        client.mode = "replay";
        client.buffer = [frame];
        this.replay(client).catch(() => client.socket.terminate());
        return;
      }
      client.lastSentSeq = frame.seq;
    }
    client.socket.send(frame.json);
  }

  /**
   * Sends every ball after `client.lastSentSeq`, then the frames buffered meanwhile, then switches
   * to live. The last read, the flush and the switch run with no `await` between them, so no ball
   * can slip through.
   */
  async replay(client: Client): Promise<void> {
    let emptyReads = 0;
    while (client.socket.readyState === client.socket.OPEN) {
      const chunk = await this.ballsAfter(client.lastSentSeq);
      if (chunk.length > 0) {
        emptyReads = 0;
        await this.sendChunk(client, chunk);
        continue;
      }
      if (this.flushBuffer(client)) {
        client.mode = "live";
        return;
      }
      // A buffered ball is ahead of the database. That should not happen; let the client reconnect.
      if (++emptyReads > 5) throw new Error("Replay could not close a gap");
    }
  }

  /** Waits until the chunk has left the process, so a slow client is never sent too much at once. */
  private sendChunk(client: Client, chunk: Frame[]): Promise<void> {
    return new Promise((resolve, reject) => {
      chunk.forEach((frame, index) => {
        const isLast = index === chunk.length - 1;
        client.socket.send(frame.json, isLast ? (error) => (error ? reject(error) : resolve()) : undefined);
      });
      client.lastSentSeq = chunk.at(-1)!.seq!;
    });
  }

  /** Returns false when the next buffered ball does not follow the last one sent. */
  private flushBuffer(client: Client): boolean {
    let frame: Frame | undefined;
    while ((frame = client.buffer[0])) {
      if (frame.seq !== null && frame.seq > client.lastSentSeq + 1) return false;
      client.buffer.shift();
      if (frame.seq !== null) {
        if (frame.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = frame.seq;
      }
      client.socket.send(frame.json);
    }
    return true;
  }
}

/** Owns every WebSocket on this instance. */
export class Hub {
  readonly instanceId = randomUUID();
  private readonly rooms = new Map<string, Promise<Room>>();
  private readonly timers: NodeJS.Timeout[];
  private readonly maxSockets: number;
  private readonly crowdMs: number;
  private readonly scoresMs: number;
  private connections = 0;
  /** The last scores that were read, as JSON. Null when the database did not answer. */
  private scores: { readAt: number; json: Promise<string | null> } = {
    readAt: 0,
    json: Promise.resolve(null),
  };

  constructor(
    private readonly db: Db,
    private readonly history: BallHistory,
    private readonly bus: EventBus,
    private readonly log: Logger,
    options: HubOptions = {},
  ) {
    const { pingMs = 25_000, sweepMs = 250, quietMs = () => 2_450 } = options;
    this.maxSockets = options.maxSockets ?? Infinity;
    this.crowdMs = options.crowdMs ?? 1_000;
    this.scoresMs = options.scoresMs ?? 5_000;
    this.timers = [
      setInterval(() => void this.forEachRoom(pingClients), pingMs),
      setInterval(() => void this.forEachRoom((room) => room.sweep(quietMs(room.matchId))), sweepMs),
      setInterval(() => void this.forEachRoom((room) => this.shareCrowd(room)), this.crowdMs),
      setInterval(() => void this.shareScores(), this.scoresMs),
    ];
  }

  /** Sockets open on this instance. */
  get connectionCount(): number {
    return this.connections;
  }

  /** Serves one new socket. `since` is the raw query value, because it is untrusted. */
  async connect(socket: WebSocket, matchId: string, since: string | null): Promise<void> {
    this.connections += 1;
    socket.on("close", () => (this.connections -= 1));
    socket.on("error", () => socket.terminate());
    if (this.connections > this.maxSockets) {
      return refuse(socket, "unavailable", "This server is full. Try again in a moment.");
    }
    if (since !== null && !/^\d{1,10}$/.test(since)) {
      return refuse(socket, "invalid_since", "since must be a whole number, 0 or more.");
    }
    let room: Room;
    try {
      room = await this.openRoom(matchId);
    } catch (error) {
      if (error instanceof HttpError) return refuse(socket, "match_not_found", error.message);
      this.log.error({ err: error, matchId }, "Could not open a match room");
      return refuse(socket, "unavailable", "The match could not be loaded. Try again.");
    }

    const client: Client = {
      socket,
      mode: "replay",
      buffer: [],
      lastSentSeq: 0,
      isAlive: true,
      waves: new Allowance(1, MIN_WAVE_GAP_MS),
      reactions: new Allowance(REACTIONS_PER_SECOND, 1_000),
    };
    socket.on("pong", () => (client.isAlive = true));
    socket.on("message", (data) => receiveFrom(client, room, String(data)));
    socket.on("close", () => room.clients.delete(client));
    // Registering before reading anything is what makes the replay safe.
    room.clients.add(client);
    if (socket.readyState !== socket.OPEN) {
      room.clients.delete(client);
      return;
    }
    try {
      const isFresh = Date.now() - this.scores.readAt < this.scoresMs;
      const [state, scores] = await Promise.all([
        room.state(),
        isFresh ? this.scores.json : this.readScores(),
      ]);
      socket.send(state.json);
      if (scores) socket.send(scores);
      if (room.crowd.latest) socket.send(JSON.stringify(room.crowd.latest));
      // No `since` means live only. A `since` from the future is treated the same way.
      const { match } = state;
      const from = since === null ? Infinity : await replayFrom(this.db, match, Number(since));
      client.lastSentSeq = Math.min(from, match.lastSeq);
      await room.replay(client);
    } catch (error) {
      this.log.warn({ err: error, matchId }, "Dropped a socket during replay");
      socket.terminate();
    }
  }

  /** Live numbers about this instance and one match, for anyone who wants to check them. */
  async report(matchId: string) {
    const room = await this.rooms.get(matchId)?.catch(() => null);
    return {
      sockets: this.connections,
      watching: room?.crowd.latest?.watching ?? 0,
      delivery: (room?.deliveryTimes ?? new DeliveryTimes()).report(),
    };
  }

  /** One read for everyone, however many fans are connected or arrive at the same time. */
  private readScores(): Promise<string | null> {
    const json = listMatches(this.db)
      .then((rows): ScoresMessage => ({
        type: "scores",
        matches: rows.map(({ id, state }) => scoreOf(id, state)),
      }))
      .then(JSON.stringify)
      .catch(() => null);
    this.scores = { readAt: Date.now(), json };
    return json;
  }

  private async shareScores(): Promise<void> {
    if (this.connections === 0) return;
    const json = await this.readScores();
    if (json) await this.forEachRoom((room) => room.broadcast({ seq: null, json }));
  }

  private shareCrowd(room: Room): void {
    for (const part of [room.crowd.takePart(room.clients.size), room.reactions.takePart()]) {
      // The crowd is a detail. If Redis is down, fans here still see their own crowd.
      if (part) this.bus.publish(part.matchId, part).catch(() => {});
    }
  }

  close(): void {
    for (const timer of this.timers) clearInterval(timer);
    void this.forEachRoom((room) => {
      // 1012 means "service restart". Clients reconnect with `since`.
      for (const { socket } of room.clients) {
        socket.close(1012, "Server restarting");
        setTimeout(() => socket.terminate(), 500).unref();
      }
    });
  }

  private openRoom(matchId: string): Promise<Room> {
    let room = this.rooms.get(matchId);
    if (!room) {
      room = this.createRoom(matchId);
      this.rooms.set(matchId, room);
      room.catch(() => this.rooms.delete(matchId));
    }
    return room;
  }

  private async createRoom(matchId: string): Promise<Room> {
    await getMatch(this.db, matchId); // Throws a 404 before anything is allocated.
    const room = new Room(matchId, this.db, this.history, this.log, this.instanceId, this.crowdMs);
    const early: BusMessage[] = [];
    let isLoaded = false;
    await this.bus.subscribe(matchId, (message) => (isLoaded ? room.receive(message) : early.push(message)));
    await room.load();
    isLoaded = true;
    for (const message of early) room.receive(message);
    return room;
  }

  private async forEachRoom(action: (room: Room) => void): Promise<void> {
    for (const pending of this.rooms.values()) {
      const room = await pending.catch(() => null);
      if (room) action(room);
    }
  }
}

/** A tap by one fan. What comes too fast is ignored, and when both allowances are used up, not even read. */
function receiveFrom({ waves, reactions }: Client, room: Room, raw: string): void {
  const now = Date.now();
  const [mayWave, mayReact] = [waves.isLeft(now), reactions.isLeft(now)];
  if (!mayWave && !mayReact) return;
  const message = readFanMessage(raw);
  if (message?.type === "wave" && mayWave) room.crowd.wave(message.placard);
  if (message?.type === "reaction" && mayReact) room.reactions.add(message.reaction);
  // Nonsense uses up both, so nobody can keep the server busy with it.
  if (mayWave && message?.type !== "reaction") waves.use(now);
  if (mayReact && message?.type !== "wave") reactions.use(now);
}

function pingClients(room: Room): void {
  for (const client of room.clients) {
    if (!client.isAlive) {
      client.socket.terminate();
      continue;
    }
    client.isAlive = false;
    client.socket.ping();
  }
}

/** Browsers cannot read an HTTP error from a failed upgrade, so say why and then close. */
function refuse(socket: WebSocket, code: ErrorMessage["code"], message: string): void {
  const error: ErrorMessage = { type: "error", code, message };
  socket.send(JSON.stringify(error));
  socket.close(code === "match_not_found" ? 4404 : code === "invalid_since" ? 4400 : 1013, code);
}
