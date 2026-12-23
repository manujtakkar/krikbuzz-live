import { useCallback, useEffect, useState } from "react";
import {
  bucketForRuns,
  BUCKETS,
  currentInnings,
  getTeam,
  type Bucket,
  type LeaderboardEntry,
  type MatchState,
  type Prediction,
} from "@krikbuzz/shared";
import { FormError, Notice, useRequestError } from "../components/Notice";
import { api } from "../lib/api";
import { MATCH } from "../lib/currentMatch";
import { applyResult, nextPredictableOver } from "../lib/match";
import type { FeedView } from "../lib/matchFeed";
import { matchFeed } from "../lib/matchFeed";
import { requireLogin, sessionStore } from "../lib/session";
import { useStore } from "../lib/store";

export function PredictTab({ view }: { view: FeedView }) {
  const session = useStore(sessionStore);
  const { snapshot, leaderboard, lastResult } = view.feed;
  const { predictions, add, error, reload } = useMyPredictions(session?.token, lastResult);

  if (!snapshot) return <Notice>Loading the match…</Notice>;
  const { state, round } = snapshot;
  const thisRound = predictions?.filter((each) => each.round === round) ?? [];

  return (
    <div className="grid gap-6">
      <NextOver
        state={state}
        predictions={thisRound}
        onPredicted={add}
        isOffline={view.status === "offline"}
      />
      <CurrentOver state={state} predictions={thisRound} />
      <section aria-labelledby="leaderboard-title">
        <h2 id="leaderboard-title" className="mb-2 text-2xl">
          Leaderboard
        </h2>
        <Leaderboard entries={leaderboard} myId={session?.user.id} />
      </section>
      {session && (
        <section aria-labelledby="history-title">
          <h2 id="history-title" className="mb-2 text-2xl">
            Your predictions
          </h2>
          {error ? <Notice onRetry={reload}>{error}</Notice> : <History predictions={predictions} />}
        </section>
      )}
    </div>
  );
}

/** Loads this fan's predictions, then keeps them current from the broadcast results. */
function useMyPredictions(token: string | undefined, lastResult: FeedView["feed"]["lastResult"]) {
  const [loaded, setLoaded] = useState<{ token: string; list: Prediction[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!token) return;
    api
      .myPredictions()
      .then(({ predictions }) => {
        setLoaded({ token, list: predictions });
        setError(null);
      })
      .catch((problem: Error) => setError(problem.message));
  }, [token]);

  useEffect(reload, [reload]);
  useEffect(() => {
    if (matchFeed.get().feed.leaderboard) return;
    api
      .leaderboard()
      .then(({ leaderboard }) =>
        matchFeed.update((view) => ({ ...view, feed: { ...view.feed, leaderboard } })),
      )
      .catch(() => {}); // The next settled over broadcasts it anyway.
  }, []);

  // Ignore a list that belongs to an account that has logged out.
  const list = loaded && loaded.token === token ? loaded.list : null;
  return {
    predictions: list && lastResult ? applyResult(list, lastResult) : list,
    error,
    reload,
    add: (prediction: Prediction) =>
      setLoaded((current) =>
        token ? { token, list: [prediction, ...(current?.token === token ? current.list : [])] } : null,
      ),
  };
}

const bandText = (bucket: Bucket) => bucket.replace("-", "–");

const find = (predictions: Prediction[], innings: number, over: number) =>
  predictions.find((each) => each.innings === innings && each.over === over);

function NextOver(props: {
  state: MatchState;
  predictions: Prediction[];
  onPredicted(prediction: Prediction): void;
  isOffline: boolean;
}) {
  const { state, predictions, onPredicted, isOffline } = props;
  const next = nextPredictableOver(state);
  const error = useRequestError();
  const [isBusy, setIsBusy] = useState(false);

  if (!next) {
    return (
      <section>
        <h2 className="text-2xl">No more overs to predict in this match</h2>
        <p className="text-dust">
          {MATCH.record ? "It starts again" : "The next match starts"} as soon as this one ends.
        </p>
      </section>
    );
  }

  const mine = find(predictions, next.innings, next.over);
  const batting = getTeam(next.innings === 2 ? secondBattingTeam(state) : state.innings[0]!.battingTeamId);

  async function choose(bucket: Bucket) {
    if (!requireLogin("Save your prediction and join the leaderboard.")) return;
    setIsBusy(true);
    error.clear();
    try {
      onPredicted((await api.predict({ ...next!, bucket })).prediction);
    } catch (problem) {
      error.show(problem);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <section aria-labelledby="next-over-title">
      <h2 id="next-over-title" className="text-2xl">
        How many runs in over {next.over}?
      </h2>
      <p className="text-dust">
        {batting.name} batting. Locks when the first ball is bowled. Exact band 10 points, next band 3.
      </p>
      <div role="group" aria-labelledby="next-over-title" className="mt-3 grid grid-cols-3 gap-2">
        {BUCKETS.map((bucket) => (
          <button
            key={bucket}
            aria-pressed={mine?.bucket === bucket}
            disabled={isBusy || isOffline || mine !== undefined}
            onClick={() => void choose(bucket)}
            className="grid min-h-20 place-items-center rounded-lg bg-board font-board text-4xl font-extrabold not-disabled:hover:bg-line disabled:bg-pitch disabled:text-dust aria-pressed:bg-lamp aria-pressed:text-night"
          >
            {bandText(bucket)}
          </button>
        ))}
      </div>
      <p className="mt-2 min-h-6 text-sm" role="status">
        {mine && `Saved: ${bandText(mine.bucket)} runs in over ${mine.over}.`}
        {isOffline && "You are offline. Predictions open again when you reconnect."}
      </p>
      <FormError message={error.text} />
    </section>
  );
}

function secondBattingTeam(state: MatchState): string {
  return state.innings[0]!.bowlingTeamId;
}

/** The over in progress is locked. Shows how the fan's call is going. */
function CurrentOver({ state, predictions }: { state: MatchState; predictions: Prediction[] }) {
  const innings = currentInnings(state);
  const over = innings.overs.at(-1);
  if (!over || over.complete || innings.complete) return null;
  const mine = find(predictions, innings.number, over.over);
  return (
    <section className="rounded-lg bg-pitch p-4 ring-1 ring-line" aria-labelledby="current-over-title">
      <h2 id="current-over-title" className="text-xl">
        Over {over.over} is locked
      </h2>
      <p className="numeric text-dust">
        {over.runs} {over.runs === 1 ? "run" : "runs"} so far, in the {bandText(bucketForRuns(over.runs))}{" "}
        band.{" "}
        {mine ? (
          <b className="font-semibold text-chalk">You called {bandText(mine.bucket)}.</b>
        ) : (
          "You did not predict it."
        )}
      </p>
    </section>
  );
}

function Leaderboard({ entries, myId }: { entries: LeaderboardEntry[] | null; myId: string | undefined }) {
  if (!entries) return <Notice>Loading the leaderboard…</Notice>;
  if (entries.length === 0) return <Notice>Nobody has predicted yet. Be the first on the board.</Notice>;
  return (
    <table className="numeric w-full text-left">
      <thead className="text-sm text-dust">
        <tr>
          <th scope="col" className="w-10 py-1 font-medium">
            <abbr title="Rank" className="no-underline">
              #
            </abbr>
          </th>
          <th scope="col" className="font-medium">
            Fan
          </th>
          <th scope="col" className="text-right font-medium">
            Exact
          </th>
          <th scope="col" className="text-right font-medium">
            Points
          </th>
        </tr>
      </thead>
      <tbody>
        {entries.slice(0, 20).map((entry) => (
          <tr
            key={entry.userId}
            className={`border-t border-line/60 ${entry.userId === myId ? "text-lamp" : ""}`}
          >
            <td className="py-2 font-board text-lg font-bold">{entry.rank}</td>
            <td className="max-w-0 truncate">
              {entry.name}
              {entry.userId === myId && " (you)"}
            </td>
            <td className="text-right">{entry.correct}</td>
            <td className="text-right font-semibold">{entry.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function History({ predictions }: { predictions: Prediction[] | null }) {
  if (!predictions) return <Notice>Loading your predictions…</Notice>;
  if (predictions.length === 0) return <Notice>You have not made a prediction yet.</Notice>;
  return (
    <ul className="numeric">
      {predictions.slice(0, 20).map((each) => (
        <li key={each.id} className="flex justify-between gap-3 border-t border-line/60 py-2">
          <span>
            Match {each.round}, innings {each.innings}, over {each.over}:{" "}
            <b className="font-semibold">{bandText(each.bucket)}</b>
          </span>
          <span className="shrink-0 text-dust">{outcomeText(each)}</span>
        </li>
      ))}
    </ul>
  );
}

function outcomeText({ status, points, actualRuns }: Prediction): React.ReactNode {
  if (status === "pending") return "Waiting";
  if (status === "void") return "Not bowled";
  return (
    <>
      {actualRuns} runs, <b className={points ? "font-semibold text-lamp" : "font-semibold"}>+{points}</b>
    </>
  );
}
