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
import { teamColor, timeOf } from "../lib/match";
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

  const batting = getTeam(innings.battingTeamId);
  const color = teamColor(batting.id);
  return (
    <section
      aria-label="Scoreboard"
      data-part="score"
      className="relative isolate overflow-hidden bg-night sideways:col-span-2 sideways:grid sideways:grid-cols-2 lg:order-2 lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:rounded-2xl"
    >
      {view.savedAt && (
        <p className="bg-lamp px-3 py-1 text-sm font-semibold text-night sideways:col-span-2 lg:col-span-2 lg:px-5">
          Saved scorecard from {timeOf(view.savedAt)}. It will update when you are back online.
        </p>
      )}
      {/* The board wears the colour of the side that bats, and changes with it. */}
      <div
        className="relative overflow-hidden px-3 pt-1.5 pb-2 text-night transition-colors duration-700 sideways:py-1 lg:px-5 lg:py-3 lg:[clip-path:polygon(0_0,100%_0,calc(100%-2.5rem)_100%,0_100%)]"
        style={{ background: color }}
      >
        <span
          aria-hidden="true"
          className="loud absolute -right-1 -bottom-[0.26em] text-[8.5rem] leading-none text-night opacity-[0.09] select-none lg:right-8 lg:text-[12rem]"
        >
          {batting.code}
        </span>
        <div className="relative flex items-end justify-between gap-2 lg:pr-6 xl:pr-10">
          <div className="min-w-0">
            <h2 className="truncate text-base leading-tight lg:text-xl">{batting.name}</h2>
            <Score runs={innings.runs} wickets={innings.wickets} />
          </div>
          <dl
            data-part="stats"
            className="numeric grid shrink-0 grid-cols-[auto_auto] gap-x-2 pb-1 text-sm leading-snug font-medium xl:text-base"
          >
            <Stat name="Overs" value={formatOvers(innings.legalBalls)} />
            <Stat name="Run rate" value={runRate(innings.runs, innings.legalBalls).toFixed(2)} />
            {state.target !== null && <Stat name="Target" value={String(state.target)} />}
          </dl>
        </div>
        <p className="numeric relative mt-0.5 text-sm font-bold sideways:text-xs lg:pr-8 xl:text-base">
          {state.result
            ? `${state.result.text}. ${MATCH.record ? "The replay starts again soon." : "Next match starting."}`
            : chase
              ? `Need ${chase.runs} from ${chase.balls} ${chase.balls === 1 ? "ball" : "balls"} at ${chase.rate.toFixed(2)} an over`
              : `First innings, ${getTeam(first.bowlingTeamId).name} bowling`}
        </p>
      </div>
      <div className="px-3 pt-1.5 pb-2 sideways:py-1 lg:self-center lg:py-3 lg:pr-5 lg:pl-0">
        <WinMeter state={state} />
        <Players innings={innings} />
        <ThisOver over={innings.overs.at(-1)} />
      </div>
    </section>
  );
}

function ThisOver({ over }: { over: OverSummary | undefined }) {
  return (
    <div data-part="over" className="mt-1.5 flex items-center gap-1.5 sideways:mt-0.5 lg:mt-2.5">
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
    <p className="text-[3.5rem] leading-none sideways:text-[2.1rem] lg:text-[3.6rem] xl:text-[clamp(4rem,6.4vw,6.4rem)]">
      <span className="sr-only">
        {runs} for {wickets}
      </span>
      <span aria-hidden="true" data-part="digits" className="flex w-fit items-baseline">
        {[...String(runs)].map((digit, index) => (
          // The key includes the digit, so a changed plate is replaced and drops into place.
          <span key={`${index}-${digit}`} className="digit roll-in">
            {digit}
          </span>
        ))}
        <span className="loud px-[0.04em] text-[0.62em] opacity-70">/</span>
        {[...String(wickets)].map((digit, index) => (
          <span key={`${index}-${digit}`} className="digit roll-in">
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
      <dt>{name}</dt>
      <dd className="text-right font-extrabold">{value}</dd>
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
    <div className="numeric mt-1.5 grid grid-cols-2 gap-x-4 text-sm sideways:mt-0.5 lg:mt-2 lg:gap-x-6 lg:text-base">
      <ul aria-label="Batters">
        {batters.map((card) => (
          <li key={card.playerId} className="flex justify-between gap-2">
            <span className="truncate">
              {getPlayer(card.playerId).shortName}
              {card.playerId === innings.strikerId && (
                <>
                  <span aria-hidden="true" className="text-ball">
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
      className="grid min-h-48 place-items-center bg-night p-4 text-center text-dust sideways:col-span-2 lg:order-2 lg:min-h-36 lg:rounded-2xl"
    >
      {status === "offline"
        ? "You are offline, and no scorecard has been saved on this device yet."
        : status === "reconnecting"
          ? "The score could not be loaded. Trying again…"
          : "Loading the score…"}
    </section>
  );
}
