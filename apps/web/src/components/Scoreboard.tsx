import {
  chaseEquation,
  currentInnings,
  formatOvers,
  getPlayer,
  getTeam,
  runRate,
  type InningsState,
  type OverSummary,
} from "@krikbuzz/shared";
import { MATCH } from "../lib/currentMatch";
import { timeOf } from "../lib/match";
import type { ConnectionStatus, FeedView } from "../lib/matchFeed";
import { BallChip } from "./BallChip";
import { WinMeter } from "./WinMeter";

/** Always visible: everything a fan needs at a glance. */
export function Scoreboard({ view }: { view: FeedView }) {
  const { snapshot } = view.feed;
  if (!snapshot) return <ScoreboardSkeleton status={view.status} />;

  const { state } = snapshot;
  const innings = currentInnings(state);
  const first = state.innings[0]!;
  const chase = chaseEquation(state);

  return (
    <section
      aria-label="Scoreboard"
      data-part="score"
      className="bg-board px-3 pt-2 pb-2.5 sideways:col-span-2 sideways:grid sideways:grid-cols-2 sideways:items-center sideways:gap-x-4 sideways:py-1.5 lg:rounded-lg lg:px-5 lg:py-4 xl:grid xl:grid-cols-2 xl:items-center xl:gap-x-6"
    >
      {view.savedAt && (
        <p className="mb-2 rounded-plate bg-lamp px-2 py-1 text-sm font-medium text-night sideways:col-span-2 xl:col-span-2">
          Saved scorecard from {timeOf(view.savedAt)}. It will update when you are back online.
        </p>
      )}
      <div>
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-lg leading-tight lg:text-2xl">
              {getTeam(innings.battingTeamId).name}
            </h2>
            <Score runs={innings.runs} wickets={innings.wickets} />
          </div>
          <dl
            data-part="stats"
            className="numeric grid shrink-0 grid-cols-[auto_auto] gap-x-2 text-sm leading-snug lg:text-base"
          >
            <Stat name="Overs" value={formatOvers(innings.legalBalls)} />
            <Stat name="Run rate" value={runRate(innings.runs, innings.legalBalls).toFixed(2)} />
            {state.target !== null && <Stat name="Target" value={String(state.target)} />}
          </dl>
        </div>
        <p className="numeric mt-1.5 text-sm font-medium text-lamp lg:text-base">
          {state.result
            ? `${state.result.text}. ${MATCH.record ? "The replay starts again soon." : "Next match starting."}`
            : chase
              ? `Need ${chase.runs} from ${chase.balls} ${chase.balls === 1 ? "ball" : "balls"} at ${chase.rate.toFixed(2)} an over`
              : `First innings, ${getTeam(first.bowlingTeamId).name} bowling`}
        </p>
        <WinMeter state={state} />
      </div>
      <div>
        <Players innings={innings} />
        <ThisOver over={innings.overs.at(-1)} />
      </div>
    </section>
  );
}

function ThisOver({ over }: { over: OverSummary | undefined }) {
  return (
    <div data-part="over" className="mt-2 flex items-center gap-1.5 lg:mt-3">
      <span className="shrink-0 text-xs text-dust lg:text-sm">Over {over?.over ?? 1}</span>
      {/* The newest ball always shows. Older ones without room wrap onto a second line, which is cut off. */}
      <ol
        aria-label="Balls this over, newest first"
        className="flex h-7 min-w-0 flex-1 flex-row-reverse flex-wrap justify-end gap-1 overflow-hidden"
      >
        {over?.balls
          .map((label, index) => (
            <li key={index} className="flex">
              <BallChip label={label} size="sm" />
            </li>
          ))
          .reverse()}
      </ol>
      {over && (
        <span className="numeric shrink-0 text-xs text-dust lg:text-sm">
          {over.runs} {over.runs === 1 ? "run" : "runs"}
        </span>
      )}
    </div>
  );
}

function Score({ runs, wickets }: { runs: number; wickets: number }) {
  return (
    <p className="mt-1 text-[2.9rem] leading-none sideways:text-[2rem] lg:text-[4rem]">
      <span className="sr-only">
        {runs} for {wickets}
      </span>
      <span aria-hidden="true" data-part="digits" className="flex w-fit items-center gap-[0.05em]">
        {[...String(runs)].map((digit, index) => (
          // The key includes the digit, so a changed plate is replaced and drops into place.
          <span key={`${index}-${digit}`} className="plate drop-in">
            {digit}
          </span>
        ))}
        <span className="font-board text-[0.7em] font-bold text-dust">/</span>
        {[...String(wickets)].map((digit, index) => (
          <span key={`${index}-${digit}`} className="plate drop-in text-cherry-light">
            {digit}
          </span>
        ))}
      </span>
    </p>
  );
}

function Stat({ name, value }: { name: string; value: string }) {
  return (
    <>
      <dt className="text-dust">{name}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </>
  );
}

function Players({ innings }: { innings: InningsState }) {
  const bowlerId = innings.overs.at(-1)?.bowlerId;
  const bowler = innings.bowlers.find((card) => card.playerId === bowlerId);
  // Keep each batter on the same line when the strike changes, so the names do not jump about.
  const batters = innings.batters.filter(
    (card) => card.playerId === innings.strikerId || card.playerId === innings.nonStrikerId,
  );
  return (
    <div className="numeric mt-2 grid grid-cols-2 gap-x-3 rounded-plate bg-board-dark px-2.5 py-1.5 text-sm lg:gap-x-6 lg:px-4 lg:py-2.5 lg:text-base xl:mt-0">
      <ul aria-label="Batters">
        {batters.map((card) => (
          <li key={card.playerId} className="flex justify-between gap-2">
            <span className="truncate">
              {getPlayer(card.playerId).shortName}
              {card.playerId === innings.strikerId && (
                <>
                  <span aria-hidden="true" className="text-lamp">
                    {" "}
                    ●
                  </span>
                  <span className="sr-only"> on strike</span>
                </>
              )}
            </span>
            <span className="shrink-0">
              <b className="font-semibold">{card.runs}</b> <span className="text-dust">({card.balls})</span>
            </span>
          </li>
        ))}
      </ul>
      <div>
        <p className="text-dust">Bowling</p>
        {bowler ? (
          <p className="flex justify-between gap-2">
            <span className="truncate">{getPlayer(bowler.playerId).shortName}</span>
            <span className="shrink-0">
              <b className="font-semibold">
                {bowler.wickets}/{bowler.runs}
              </b>{" "}
              <span className="text-dust">({formatOvers(bowler.legalBalls)})</span>
            </span>
          </p>
        ) : (
          <p>New bowler</p>
        )}
      </div>
    </div>
  );
}

function ScoreboardSkeleton({ status }: { status: ConnectionStatus }) {
  return (
    <section
      aria-label="Scoreboard"
      aria-busy={status !== "offline"}
      className="grid min-h-48 place-items-center bg-board p-4 text-center text-dust lg:rounded-lg"
    >
      {status === "offline"
        ? "You are offline, and no scorecard has been saved on this device yet."
        : status === "reconnecting"
          ? "The score could not be loaded. Trying again…"
          : "Loading the score…"}
    </section>
  );
}
