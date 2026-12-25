import {
  Allowance,
  REACTIONS_PER_SECOND,
  type BallMessage,
  type Placard,
  type Reaction,
  type ReactionMessage,
  type ServerMessage,
  type WaveMessage,
} from "@krikbuzz/shared";
import { api, feedUrl } from "./api";
import { backoffDelay } from "./backoff";
import {
  emptyFeed,
  lastSeqOf,
  mergeChat,
  mergeSummaries,
  reduceFeed,
  sumUpMissed,
  type Feed,
  type Missed,
} from "./feed";
import { readScorecard, saveScorecard } from "./offline";
import { Store } from "./store";

export type ConnectionStatus = "loading" | "live" | "catching-up" | "delayed" | "reconnecting" | "offline";

const INITIAL_BALLS = 30;
/** After a while without a network, enough to add up four minutes. */
const MORE_BALLS = 120;
/** The scores come every 5 s in every match, so after this much silence a connection is dead, or will never open. */
const SILENCE_LIMIT_MS = 10_000;
/** After this many sockets in a row that did not open, the network probably blocks them. */
const BLOCKED_AFTER = 3;
/** After this long away, load the latest balls again instead of replaying hundreds. */
const STALE_AFTER_MS = 10 * 60_000;

export interface FeedView {
  feed: Feed;
  status: ConnectionStatus;
  /** Set while showing a scorecard saved earlier, because nothing newer could be loaded. */
  savedAt: number | null;
  /** Set after a lost connection, once every missed ball has arrived. */
  missed: Missed | null;
  /** The last ball that arrived while it was bowled. Replayed and loaded balls are not news. */
  newsSeq: number;
}

/** Loads the match once over REST, then keeps it current over the WebSocket. */
export class MatchFeed extends Store<FeedView> {
  private socket: WebSocket | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private watchdog: ReturnType<typeof setInterval> | undefined;
  private attempt = 0;
  /** Sockets in a row that did not open. */
  private unopened = 0;
  private lastMessageAt = 0;
  /** Seq to reach before we stop saying "Catching up". */
  private catchUpTo = 0;
  private hasLoaded = false;
  /** Balls that came while this fan had no connection. Null when no connection was lost. */
  private replayed: BallMessage[] | null = null;
  private readonly reactions = new Allowance(REACTIONS_PER_SECOND, 1_000);
  private readonly liveListeners = new Set<(message: ServerMessage) => void>();

  constructor() {
    const saved = readScorecard();
    super({
      feed: saved ? { ...emptyFeed, snapshot: saved.snapshot } : emptyFeed,
      status: navigator.onLine ? "loading" : "offline",
      savedAt: saved?.savedAt ?? null,
      missed: null,
      newsSeq: 0,
    });
  }

  start(): () => void {
    const retryNow = () => {
      if (this.isSocketHealthy()) return;
      this.attempt = 0;
      void this.connect();
    };
    const goOffline = () => {
      this.dropSocket();
      this.setStatus("offline");
    };
    const onVisible = () => document.visibilityState === "visible" && retryNow();
    window.addEventListener("online", retryNow);
    window.addEventListener("offline", goOffline);
    document.addEventListener("visibilitychange", onVisible);
    this.watchdog = setInterval(() => {
      if (this.socket && this.isSilent()) this.reconnectLater();
    }, 2_000);
    void this.connect();
    return () => {
      window.removeEventListener("online", retryNow);
      window.removeEventListener("offline", goOffline);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(this.watchdog);
      this.dropSocket();
    };
  }

  /** Holds up a card in the crowd. It is only fun, so it is not repeated when the network is down. */
  wave(placard: Placard): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ type: "wave", placard } satisfies WaveMessage));
  }

  /** Sends a reaction to every fan. False when the network is down, or when the server would ignore it. */
  react(reaction: Reaction): boolean {
    const now = Date.now();
    if (this.socket?.readyState !== WebSocket.OPEN || !this.reactions.isLeft(now)) return false;
    this.reactions.use(now);
    this.socket.send(JSON.stringify({ type: "reaction", reaction } satisfies ReactionMessage));
    return true;
  }

  /** Tells what happens right now, once the page has it. Replayed balls and loaded ones stay out of it. */
  onLive(listener: (message: ServerMessage) => void): () => void {
    this.liveListeners.add(listener);
    return () => this.liveListeners.delete(listener);
  }

  dismissMissed(): void {
    this.update((view) => ({ ...view, missed: null }));
  }

  private isSocketHealthy(): boolean {
    return this.socket?.readyState === WebSocket.OPEN && !this.isSilent();
  }

  private isSilent(): boolean {
    return Date.now() - this.lastMessageAt > SILENCE_LIMIT_MS;
  }

  private async connect(): Promise<void> {
    this.dropSocket();
    const isStale = this.hasLoaded && Date.now() - this.lastMessageAt > STALE_AFTER_MS;
    try {
      if (!this.hasLoaded || isStale) await this.load();
      else if (this.unopened >= BLOCKED_AFTER) await this.fetchNews();
    } catch {
      this.setStatus("reconnecting");
      this.reconnectLater();
      return;
    }
    this.openSocket();
  }

  private async load(): Promise<void> {
    const { feed, status } = this.get();
    // The app was opened without a network. Until now this fan has seen the saved scorecard.
    const seen = status === "loading" ? 0 : lastSeqOf(feed);
    // The snapshot comes second, so it is never older than the balls.
    const { balls } = await api.recentBalls(seen ? MORE_BALLS : INITIAL_BALLS);
    const [{ snapshot }, { summaries }] = await Promise.all([api.snapshot(), api.summaries()]);
    this.hasLoaded = true;
    // After a longer time these are not all of the missed balls, so there is nothing to add up.
    const hasAll = seen > 0 && balls.length > 0 && balls[0]!.seq <= seen + 1;
    this.replayed = hasAll ? balls.filter((ball) => ball.seq > seen) : null;
    this.update((view) => ({
      ...view,
      savedAt: null,
      feed: { ...view.feed, snapshot, balls, summaries: mergeSummaries([], summaries) },
    }));
    saveScorecard(snapshot);
  }

  /**
   * Some networks let web pages through but block WebSockets. Then each new attempt first gets the balls,
   * the chat and the scores over HTTP, so the match goes on, a few seconds late.
   */
  private async fetchNews(): Promise<void> {
    const since = lastSeqOf(this.get().feed);
    const [{ balls }, { messages }, { matches }] = await Promise.all([
      api.ballsAfter(since),
      api.chatHistory(),
      api.scores(),
    ]);
    this.attempt = 2; // The server answers, so the next attempt can come within two seconds.
    // The first time, the fan may have missed these balls. After that, they are only late.
    this.replayed = this.get().status === "delayed" ? null : (this.replayed ?? []).concat(balls);
    this.update((view) => {
      const feed = balls.reduce(reduceFeed, view.feed);
      const chat = mergeChat(feed.chat, messages);
      return { ...view, status: "delayed", feed: { ...feed, chat, scores: matches } };
    });
    saveScorecard(this.get().feed.snapshot!);
  }

  private openSocket(): void {
    this.dropSocket(); // Two overlapping connects must not leave two sockets open.
    const socket = new WebSocket(feedUrl(lastSeqOf(this.get().feed)));
    this.socket = socket;
    this.lastMessageAt = Date.now();
    this.unopened++;
    socket.onopen = () => (this.unopened = 0);
    socket.onmessage = (event) => {
      if (socket === this.socket) this.receive(JSON.parse(String(event.data)) as ServerMessage);
    };
    socket.onclose = () => {
      if (socket === this.socket) this.reconnectLater();
    };
  }

  private receive(message: ServerMessage): void {
    this.lastMessageAt = Date.now();
    // The server cannot serve us now and closes the connection next. That is not "Live".
    if (message.type === "error") return;
    if (message.type === "state") {
      this.attempt = 0;
      if (message.lastSeq < lastSeqOf(this.get().feed)) {
        // The server has less than we do, so its data was reset. Start again.
        this.hasLoaded = false;
        void this.connect();
        return;
      }
      this.catchUpTo = message.lastSeq;
    }
    const isReplayed =
      message.type === "ball" && message.seq <= Math.max(this.catchUpTo, lastSeqOf(this.get().feed));
    this.update((view) => {
      const feed = reduceFeed(view.feed, message);
      const isBehind = lastSeqOf(feed) < this.catchUpTo;
      const newsSeq = message.type === "ball" && !isReplayed ? message.seq : view.newsSeq;
      return { ...view, feed, newsSeq, status: isBehind ? "catching-up" : "live", savedAt: null };
    });
    this.addUpMissed(message);
    const { feed, status } = this.get();
    // With every live ball, so that the saved score is always the last one the fan saw.
    if (message.type === "ball" && status === "live" && feed.snapshot) saveScorecard(feed.snapshot);
    if (status === "live" && !isReplayed) this.liveListeners.forEach((listener) => listener(message));
  }

  /** Collects the replayed balls, and says what they were once the last one has arrived. */
  private addUpMissed(message: ServerMessage): void {
    if (!this.replayed) return;
    if (message.type === "ball" && message.seq <= this.catchUpTo) this.replayed.push(message);
    if (this.get().status !== "live") return;
    const missed = sumUpMissed(this.replayed);
    this.replayed = null;
    if (missed) this.update((view) => ({ ...view, missed }));
  }

  private reconnectLater(): void {
    this.dropSocket();
    if (!navigator.onLine) this.setStatus("offline");
    // "Delayed" stays, because the balls still come.
    else if (this.get().status !== "delayed") this.setStatus("reconnecting");
    this.retryTimer = setTimeout(() => void this.connect(), backoffDelay(this.attempt++));
  }

  private dropSocket(): void {
    clearTimeout(this.retryTimer);
    const old = this.socket;
    if (!old) return;
    this.socket = undefined;
    this.replayed ??= [];
    old.close();
  }

  private setStatus(status: ConnectionStatus): void {
    this.update((view) => ({ ...view, status }));
  }
}

export const matchFeed = new MatchFeed();
