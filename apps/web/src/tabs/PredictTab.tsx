import { useEffect, useState } from "react";
import {
  BUCKETS,
  currentInnings,
  getTeam,
  nextPredictableOver,
  type Bucket,
  type LeaderboardEntry,
  type MatchState,
  type Prediction,
  type StateMessage,
} from "@krikbuzz/shared";
import { FormError, NoMatchYet, Notice, useRequestError } from "../components/Notice";
import { useGlide } from "../effects/glide";
import { api, ApiError } from "../lib/api";
import { MATCH } from "../lib/currentMatch";
import { bandOf, bandText, findPrediction, ranksOf } from "../lib/match";
import type { FeedView } from "../lib/matchFeed";
import { loadLeaderboard, myPredictions } from "../lib/predictions";
import { requireLogin, sessionStore } from "../lib/session";
import { useStore } from "../lib/store";
import { RoomSection } from "../rooms/RoomSection";

export function PredictTab({ view }: { view: FeedView }) {
  const session = useStore(sessionStore);
  const { list, error } = useStore(myPredictions);
  const { snapshot } = view.feed;
  useEffect(() => {
    void loadLeaderboard();
    void myPredictions.load(); // The fan may have predicted on another device.
  }, []);

  if (!snapshot) return <NoMatchYet status={view.status} what="match" />;

  return (
    <div className="grid gap-6">
      <NextOver snapshot={snapshot} list={list} isOffline={view.status === "offline"} />
      <LatestOver snapshot={snapshot} list={list} />
      <RoomSection view={view} myId={session?.user.id} />
      <section aria-labelledby="leaderboard-title">
        <h2 id="leaderboard-title" className="mb-2 text-2xl">
          Leaderboard
        </h2>
        <Leaderboard view={view} myId={session?.user.id} />
      </section>
      {session && (
        <section aria-labelledby="history-title">
          <h2 id="history-title" className="mb-2 text-2xl">
            Your predictions
          </h2>
          {error ? (
            <Notice onRetry={() => void myPredictions.load()}>{error}</Notice>
          ) : (
            <History predictions={list} />
          )}
        </section>
      )}
    </div>
  );
}

interface OverProps {
  snapshot: StateMessage;
  /** This fan's predictions, when they are known. */
  list: Prediction[] | null;
}

function NextOver({ snapshot, list, isOffline }: OverProps & { isOffline: boolean }) {
  const { state, round } = snapshot;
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

  const mine = findPrediction(list, { round, ...next });
  const batting = getTeam(next.innings === 2 ? secondBattingTeam(state) : state.innings[0]!.battingTeamId);

  async function choose(bucket: Bucket) {
    if (!requireLogin("Save your prediction and join the leaderboard.")) return;
    setIsBusy(true);
    error.clear();
    try {
      myPredictions.add((await api.predict({ ...next!, bucket })).prediction);
    } catch (problem) {
      error.show(problem);
      // On another phone, for example. Then show which band it was.
      if (problem instanceof ApiError && problem.code === "already_predicted") void myPredictions.load();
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
            className="grid min-h-20 place-items-center rounded-2xl bg-board font-board text-4xl font-extrabold not-disabled:hover:bg-line disabled:bg-pitch disabled:text-dust aria-pressed:bg-lamp aria-pressed:text-night"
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

/** The over in progress is locked. Shows how the fan's call is going, and how it went until the next over begins. */
function LatestOver({ snapshot, list }: OverProps) {
  const innings = currentInnings(snapshot.state);
  const over = innings.overs.at(-1);
  if (!over) return null;
  const hasEnded = over.complete || innings.complete;
  const mine = findPrediction(list, { round: snapshot.round, innings: innings.number, over: over.over });
  return (
    <section className="rounded-2xl bg-pitch p-4 ring-1 ring-line" aria-labelledby="latest-over-title">
      <h2 id="latest-over-title" className="text-xl">
        Over {over.over} {hasEnded ? "has ended" : "is locked"}
      </h2>
      <p className="numeric text-dust">
        {over.runs} {over.runs === 1 ? "run" : "runs"}
        {hasEnded ? "" : " so far"}, in the {bandOf(over.runs)} band.{" "}
        {mine ? (
          <b className="font-semibold text-chalk">
            You called {bandText(mine.bucket)}
            {mine.points !== null && `: +${mine.points}`}.
          </b>
        ) : (
          "You did not predict it."
        )}
      </p>
    </section>
  );
}

function Leaderboard({ view, myId }: { view: FeedView; myId: string | undefined }) {
  const { feed } = view;
  if (!feed.leaderboard) return <NoMatchYet status={view.status} what="leaderboard" />;
  if (feed.leaderboard.length === 0) {
    return <Notice>Nobody has predicted yet. Be the first on the board.</Notice>;
  }
  const ranks = ranksOf(feed, myId);
  return (
    <table className="numeric w-full text-left">
      <thead className="text-sm text-dust">
        <tr>
          <th scope="col" className="min-w-10 py-1 font-medium">
            <abbr title="Rank" className="no-underline">
              #
            </abbr>
          </th>
          <th scope="col" className="w-full font-medium">
            Fan
          </th>
          <th scope="col" className="pl-3 text-right font-medium">
            Exact
          </th>
          <th scope="col" className="pl-5 text-right font-medium">
            Points
          </th>
        </tr>
      </thead>
      <Rows
        // The best 20, and this fan further down.
        entries={feed.leaderboard.filter(({ rank, userId }) => rank <= 20 || userId === myId)}
        myId={myId}
        gained={ranks.now && ranks.before ? ranks.before - ranks.now : 0}
      />
    </table>
  );
}

export function Rows(props: { entries: LeaderboardEntry[]; myId: string | undefined; gained: number }) {
  const { entries, myId, gained } = props;
  const body = useGlide(entries.map((entry) => entry.userId));
  return (
    <tbody ref={body}>
      {entries.map((entry) => {
        const isMe = entry.userId === myId;
        return (
          <tr
            key={entry.userId}
            data-row={entry.userId}
            // My own row lies on top of the others while they change places.
            className={`border-t border-line/60 ${isMe ? "relative z-10 bg-night text-lamp" : ""}`}
          >
            <td className="min-w-10 py-2 font-board text-lg font-bold">{entry.rank}</td>
            <td className="w-full max-w-0">
              <span className="flex gap-2">
                <span className="truncate">
                  {entry.name}
                  {isMe && " (you)"}
                </span>
                {isMe && gained !== 0 && <PlacesGained count={gained} />}
              </span>
            </td>
            <td className="text-right">{entry.correct}</td>
            <td className="text-right font-semibold">{entry.points}</td>
          </tr>
        );
      })}
    </tbody>
  );
}

function PlacesGained({ count }: { count: number }) {
  return (
    <span className="shrink-0 font-semibold">
      <span aria-hidden="true">
        {count > 0 ? "▲" : "▼"} {Math.abs(count)}
      </span>
      <span className="sr-only">
        {count > 0 ? "up" : "down"} {Math.abs(count)} with the last over
      </span>
    </span>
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
