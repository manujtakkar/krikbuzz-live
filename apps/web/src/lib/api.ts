import type {
  BallMessage,
  Bucket,
  ChatMessage,
  CompetitionPage,
  Film,
  ForcedOutcome,
  GamePage,
  InningsNumber,
  InningsSummaryMessage,
  LeaderboardEntry,
  LineVerdict,
  MatchScore,
  MatchVideo,
  PlayerPage,
  Prediction,
  Rankings,
  Room,
  SearchResults,
  Season,
  SeriesPage,
  StateMessage,
  StatsOverview,
  StatusReport,
  TeamPage,
  WorldMatchPage,
  WorldScores,
} from "@krikbuzz/shared";
import { MATCH } from "./currentMatch";
import { saveSession, sessionStore, type Session } from "./session";

/** Where to listen for the match. `since` is the last ball this client already has. */
export function feedUrl(since: number): string {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${location.host}/ws?matchId=${MATCH.id}&since=${since}`;
}

export class ApiError extends Error {
  constructor(
    /** 0 when the server could not be reached. */
    readonly status: number,
    readonly code: string,
    message: string,
    /** Seconds to wait, for a 429. */
    readonly retryAfter: number | null = null,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = sessionStore.get()?.token;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiError(0, "offline", "Could not reach the server. Check your connection and try again.");
  }
  const data = (await response.json().catch(() => null)) as
    (T & { error?: { code: string; message: string } }) | null;
  if (response.ok && data) return data;

  // The token is too old. The next thing this fan does gets a new one.
  if (response.status === 401 && token && sessionStore.get()?.token === token) saveSession(null);
  throw new ApiError(
    response.status,
    data?.error?.code ?? "unknown",
    data?.error?.message ?? "Something went wrong. Try again.",
    Number(response.headers.get("retry-after")) || null,
  );
}

let newFan: Promise<Session> | null = null;

/** Makes this device a fan with a name such as "Googly 417", once, also when two things ask for it at once. */
function becomeFan(): Promise<Session> {
  newFan ??= call<Session>("POST", "/auth/guest", {}).finally(() => (newFan = null));
  return newFan;
}

/**
 * For everything that belongs to a fan: predictions, chat and questions. Nobody is asked to log in. The first
 * time, and when the token has run out, the device gets a new fan first.
 */
async function asFan<T>(send: () => Promise<T>): Promise<T> {
  if (!sessionStore.get()) saveSession(await becomeFan());
  try {
    return await send();
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    saveSession(await becomeFan());
    return send();
  }
}

const match = `/matches/${MATCH.id}`;

export const api = {
  signup: (body: { email: string; password: string; name: string }) =>
    call<Session>("POST", "/auth/signup", body),
  login: (body: { email: string; password: string }) => call<Session>("POST", "/auth/login", body),
  scores: () => call<{ matches: MatchScore[] }>("GET", "/matches"),
  snapshot: () => call<{ snapshot: StateMessage }>("GET", match),
  recentBalls: (count: number) => call<{ balls: BallMessage[] }>("GET", `${match}/balls?last=${count}`),
  ballsAfter: (seq: number) => call<{ balls: BallMessage[] }>("GET", `${match}/balls?since=${seq}`),
  inningsBalls: (round: number, innings: number) =>
    call<{ balls: BallMessage[] }>("GET", `${match}/balls?round=${round}&innings=${innings}`),
  film: (round: string | null = null) =>
    call<Film>("GET", `${match}/film${round ? `?round=${encodeURIComponent(round)}` : ""}`),
  createRoom: () => call<{ room: Room }>("POST", `${match}/rooms`),
  room: (code: string) => call<{ room: Room }>("GET", `/rooms/${encodeURIComponent(code)}`),
  joinRoom: (code: string, name?: string) =>
    call<{ room: Room; session: Session | null }>("POST", `/rooms/${encodeURIComponent(code)}/join`, {
      ...(name && { name }),
    }),
  summaries: () => call<{ summaries: InningsSummaryMessage[] }>("GET", `${match}/summaries`),
  season: () => call<Season>("GET", `${match}/season`),
  world: () => call<WorldScores>("GET", "/world"),
  worldMatch: (id: string) => call<WorldMatchPage>("GET", `/world/matches/${encodeURIComponent(id)}`),
  setVideo: (id: string, url: string | null) =>
    call<{ video: MatchVideo | null }>("PUT", `/world/matches/${encodeURIComponent(id)}/video`, { url }),
  worldSeries: (id: string) => call<SeriesPage>("GET", `/world/series/${encodeURIComponent(id)}`),
  stats: () => call<StatsOverview>("GET", "/stats"),
  rankings: (id: string) => call<Rankings>("GET", `/stats/rankings/${id}`),
  competition: (id: string, season: string | null) =>
    call<CompetitionPage>(
      "GET",
      `/stats/competitions/${id}${season ? `?season=${encodeURIComponent(season)}` : ""}`,
    ),
  player: (id: string) => call<PlayerPage>("GET", `/stats/players/${encodeURIComponent(id)}`),
  team: (id: string) => call<TeamPage>("GET", `/stats/teams/${encodeURIComponent(id)}`),
  game: (id: string) => call<GamePage>("GET", `/stats/games/${encodeURIComponent(id)}`),
  searchStats: (query: string) => call<SearchResults>("GET", `/stats/search?q=${encodeURIComponent(query)}`),
  leaderboard: () => call<{ leaderboard: LeaderboardEntry[] }>("GET", `${match}/leaderboard`),
  myPredictions: () => call<{ predictions: Prediction[] }>("GET", `${match}/predictions/me`),
  predict: (body: { innings: InningsNumber; over: number; bucket: Bucket }) =>
    asFan(() => call<{ prediction: Prediction }>("POST", `${match}/predictions`, body)),
  chatHistory: () => call<{ messages: ChatMessage[] }>("GET", `${match}/chat?limit=50`),
  sendChat: (text: string) => asFan(() => call<{ message: ChatMessage }>("POST", `${match}/chat`, { text })),
  rename: (name: string) => call<{ user: Session["user"] }>("PATCH", "/me", { name }),
  ask: (question: string) =>
    asFan(() =>
      call<{ answer: string; grounded: boolean; source: string }>("POST", `${match}/ask`, { question }),
    ),
  simulate: (body: { count?: number; outcome?: ForcedOutcome }) =>
    call<{ balls: BallMessage[] }>("POST", `${match}/simulate`, body),
  status: () => call<StatusReport>("GET", "/status"),
  checkLine: (seq: number, text: string) =>
    call<LineVerdict>("POST", `${match}/balls/${seq}/check`, { text }),
  pushConfig: () => call<{ publicKey: string | null }>("GET", "/push/config"),
  pushSubscribe: (subscription: PushSubscriptionJSON) =>
    call<{ ok: true }>("POST", `${match}/push`, subscription),
  pushUnsubscribe: (endpoint: string) => call<{ ok: true }>("DELETE", `${match}/push`, { endpoint }),
};
