import { useEffect, useMemo, useRef, useState } from "react";
import {
  bowlingPlanOf,
  chanceIn,
  currentInnings,
  formatOvers,
  getTeam,
  matchOfTeam,
  playEndings,
  shortNameOf,
  swingOf,
  turningPoints,
  type BallMessage,
  type Endings,
  type ForcedOutcome,
  type MatchState,
  type Scene,
  type Team,
} from "@krikbuzz/shared";
import { BallChip } from "../components/BallChip";
import { MATCH } from "../lib/currentMatch";
import { teamColor } from "../lib/match";
import { placeOf, whatIfPath } from "../lib/whatIfPath";
import { changeBall, lengthOf, outcomeOf, playOn, shorten, situation } from "./film";
import { StoryStage } from "./StoryStage";
import { Tag } from "./StoryApp";
import { WinChart } from "./WinChart";

const CHOICES: { outcome: ForcedOutcome; name: string; words: string }[] = [
  { outcome: "0", name: "No run", words: "no run" },
  { outcome: "1", name: "1", words: "a single" },
  { outcome: "2", name: "2", words: "two runs" },
  { outcome: "4", name: "Four", words: "a four" },
  { outcome: "6", name: "Six", words: "a six" },
  { outcome: "wicket", name: "Wicket", words: "a wicket" },
  { outcome: "wide", name: "Wide", words: "a wide" },
];

/** Longer endings are cut to the moments that matter. */
const LONGEST_FILM = 14;

interface Reel {
  scenes: Scene[];
  index: number;
}

/** Changes one ball of a finished match, and plays it on from there. */
export function WhatIf({ scenes }: { scenes: Scene[] }) {
  const plan = useMemo(() => bowlingPlanOf(scenes.map(({ ball }) => ball)), [scenes]);
  const turns = useMemo(() => turningPoints(MATCH.id, scenes, 6), [scenes]);
  const biggest = turns.reduce((a, b) =>
    Math.abs(swingOf(MATCH.id, b)) > Math.abs(swingOf(MATCH.id, a)) ? b : a,
  );
  const [start] = useState(() => fromAddress(scenes, biggest));
  const [picked, setPicked] = useState<Scene>(start.scene);
  const [outcome, setOutcome] = useState<ForcedOutcome | null>(start.outcome);
  const [seed, setSeed] = useState(1);
  const [reel, setReel] = useState<Reel | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  const changed = useMemo(
    () => (outcome ? changeBall(picked, outcome, plan) : null),
    [picked, outcome, plan],
  );
  const endings = useMemo(() => (changed ? playEndings(MATCH.id, changed.after) : null), [changed]);

  // The picture shows the real ball at first, then the changed one, and then one ending after it.
  const shown = reel?.scenes[reel.index] ?? changed ?? picked;
  const [seenSeq, setSeenSeq] = useState<number | null>(null);
  const hasEnded = seenSeq === shown.ball.seq;
  useEffect(() => {
    const length = lengthOf(shown.ball, false);
    // The score changes when the ball has got there, and not before.
    const seen = setTimeout(() => setSeenSeq(shown.ball.seq), length - 900);
    const next = setTimeout(() => {
      setReel((now) => (now && now.index < now.scenes.length - 1 ? { ...now, index: now.index + 1 } : now));
    }, length);
    return () => {
      clearTimeout(seen);
      clearTimeout(next);
    };
  }, [shown.ball]);

  function pick(scene: Scene) {
    setPicked(scene);
    setOutcome(null);
    setReel(null);
    remember(scene, null);
  }
  function change(next: ForcedOutcome) {
    setOutcome(next);
    setReel(null);
    remember(picked, next);
    stage.current?.scrollIntoView({ block: "nearest" });
  }
  function playItOut() {
    if (!changed) return;
    setReel({ scenes: shorten(playOn(changed, seed, plan), LONGEST_FILM), index: 0 });
    setSeed(seed + 1);
    stage.current?.scrollIntoView({ block: "nearest" });
  }

  const firstTeam = picked.before.innings[0]!.battingTeamId;
  const hero = heroOf(picked);
  const real = scenes.at(-1)!.after;
  const { result } = shown.after;
  const isOver = result !== null && hasEnded;
  const state = hasEnded ? shown.after : shown.before;
  const isImagined = changed !== null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_25rem] lg:grid-rows-[auto_1fr]">
      {/* On a phone it stays at the top, so that a changed ball is seen from every button. */}
      <div ref={stage} className="scroll-mt-2 bg-night max-lg:sticky max-lg:top-0 max-lg:z-10">
        <StoryStage ball={shown.ball} state={state} isMoving isSlow={false} camera="tv">
          <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2">
            <Tag isLoud={isImagined}>{isImagined ? "Imagined" : "As it happened"}</Tag>
            <Tag>{scoreText(state)}</Tag>
          </div>
          {isOver && isImagined && (
            <p
              role="status"
              className="loud fade-in absolute inset-x-0 bottom-0 bg-night/85 px-4 py-3 text-center text-2xl leading-tight lg:text-4xl"
            >
              {result.winnerTeamId ? result.text : "Tied. A super over decides it"}
            </p>
          )}
        </StoryStage>
        <p className="numeric px-4 py-2 text-base leading-snug lg:px-1 lg:text-lg" aria-live="polite">
          <b className="font-semibold">{shown.ball.ballNumber}</b> {shortNameOf(shown.ball.bowler)} to{" "}
          {shortNameOf(shown.ball.batter)}
          {hasEnded && `, ${resultWords(shown.ball)}`}
          {hasEnded && !shown.after.result && need(shown.after)}
        </p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 px-4 lg:row-span-2 lg:px-0">
        <div>
          <h1 className="loud text-4xl leading-none">What if?</h1>
          <p className="mt-2 text-lg leading-snug text-dust">
            {MATCH.title}. {real.result ? `${real.result.text}.` : "This match is still on."} Change one ball
            and see.
          </p>
        </div>

        <section aria-labelledby="ball-title">
          <h2 id="ball-title" className="text-xl">
            The ball
          </h2>
          <WinChart
            scenes={scenes}
            picked={picked}
            team={hero}
            changed={endings && (hero.id === firstTeam ? endings.chance : 1 - endings.chance)}
            onPick={pick}
          />
          <ul
            ref={showPicked}
            className="relative mt-2 flex gap-2 overflow-x-auto pb-1 max-lg:-mx-4 max-lg:px-4 lg:grid lg:grid-cols-3"
          >
            {turns.map((scene) => (
              <li key={scene.ball.seq} className="w-40 shrink-0 lg:w-auto">
                <button
                  aria-pressed={scene === picked}
                  onClick={() => pick(scene)}
                  className="flex h-full w-full items-center gap-2 rounded-2xl bg-pitch p-2 text-left hover:bg-board aria-pressed:bg-board aria-pressed:ring-2 aria-pressed:ring-lamp aria-pressed:ring-inset"
                >
                  <BallChip label={scene.ball.label} size="sm" />
                  <span className="min-w-0 text-sm leading-tight">
                    <span className="block truncate font-semibold">
                      {shortNameOf(scene.ball.playerOut ?? scene.ball.batter)}
                    </span>
                    <span className="numeric text-dust">
                      {getTeam(scene.ball.battingTeamId).code} {scene.ball.ballNumber}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <AnyBall scenes={scenes} picked={picked} onPick={pick} />
        </section>

        <section aria-labelledby="change-title">
          <h2 id="change-title" className="text-xl">
            {shortNameOf(picked.ball.bowler)} to {shortNameOf(picked.ball.batter)}, {picked.ball.ballNumber}
          </h2>
          <p className="numeric mt-1 leading-snug text-dust">
            {situation(picked)}. It was {realWords(picked)}. What if it was:
          </p>
          <div role="group" aria-labelledby="change-title" className="mt-2 grid grid-cols-4 gap-2">
            {CHOICES.map(({ outcome: each, name }) => (
              <button
                key={each}
                aria-pressed={each === outcome}
                disabled={each === outcomeOf(picked.ball)}
                onClick={() => change(each)}
                className="min-h-12 rounded-xl bg-board px-1 font-board font-extrabold not-disabled:not-aria-pressed:hover:bg-line disabled:bg-pitch disabled:text-dust disabled:line-through aria-pressed:bg-lamp aria-pressed:text-night"
              >
                {name}
              </button>
            ))}
          </div>
        </section>
      </div>

      {changed && endings && (
        <Result
          picked={picked}
          endings={endings}
          words={CHOICES.find((each) => each.outcome === outcome)!.words}
          isDecided={changed.after.result !== null}
          hasPlayed={reel !== null}
          onPlay={playItOut}
        />
      )}
    </div>
  );
}

function Result(props: {
  picked: Scene;
  endings: Endings;
  words: string;
  isDecided: boolean;
  hasPlayed: boolean;
  onPlay(): void;
}) {
  const { picked, endings, words, isDecided, hasPlayed, onPlay } = props;
  const [first, second] = sidesOf(picked);
  const hero = heroOf(picked);
  const isFirst = hero === first;
  const share = (chance: number) => percent(isFirst ? chance : 1 - chance, false);
  const before = share(chanceIn(MATCH.id, picked.after));
  const now = isDecided
    ? percent(isFirst ? endings.chance : 1 - endings.chance, true)
    : share(endings.chance);
  const shares = [
    { name: first.name, share: endings.first, color: teamColor(first.id) },
    { name: "Tied, super over", share: endings.tie, color: "#b5b8da" },
    { name: second.name, share: endings.second, color: teamColor(second.id) },
  ];
  return (
    <section aria-labelledby="result-title" className="rounded-3xl bg-pitch p-4 max-lg:mx-4 lg:p-6">
      <h2 id="result-title" className="text-xl">
        {hero.name}&rsquo;s win chance
      </h2>
      <div className="grid gap-x-10 gap-y-4 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center">
        <div className="numeric mt-2 flex items-end gap-4">
          <p className="leading-none text-dust">
            <span className="block font-board text-4xl font-extrabold">{before}%</span>
            <span className="mt-1.5 block text-sm">as it was</span>
          </p>
          <span aria-hidden="true" className="pb-7 text-2xl text-dust">
            →
          </span>
          <p className="leading-none">
            <span className="block font-board text-7xl font-extrabold text-lamp" data-testid="new-chance">
              {now}%
            </span>
            <span className="mt-1.5 block text-sm">with {words}</span>
          </p>
        </div>
        {!isDecided && (
          <div>
            <div className="flex h-4 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
              {shares.map((each) => (
                <div
                  key={each.name}
                  className="transition-[width] duration-700"
                  style={{ width: `${each.share * 100}%`, background: each.color }}
                />
              ))}
            </div>
            <dl className="numeric mt-2 grid gap-0.5 text-sm">
              {shares.map((each) => (
                <div key={each.name} className="flex items-center gap-2">
                  <dt className="flex flex-1 items-center gap-2">
                    <span className="size-2.5 rounded-full" style={{ background: each.color }} />
                    {each.name}
                  </dt>
                  <dd className="font-semibold">{(each.share * 100).toFixed(0)}%</dd>
                </div>
              ))}
            </dl>
            <button className="btn mt-4 w-full text-lg" onClick={onPlay}>
              {hasPlayed ? "Play another ending" : "Play it out"}
            </button>
            <p className="mt-3 text-sm leading-snug text-dust">
              Your device has just played the rest of this match {endings.count.toLocaleString("en-IN")}{" "}
              times. {Math.round(endings.lastBall * 100)}% of the endings were still open at the last ball. No
              AI is used here, only the score, the wickets and the balls left
              {MATCH.record && ", corrected with 551 real internationals"}.
            </p>
          </div>
        )}
        {isDecided && <p className="mt-3">This ball would have ended the match.</p>}
      </div>
    </section>
  );
}

/** Every ball of the match, an over at a time. */
function AnyBall(props: { scenes: Scene[]; picked: Scene; onPick(scene: Scene): void }) {
  const { scenes, picked, onPick } = props;
  const { innings, over } = picked.ball;
  const inInnings = scenes.filter(({ ball }) => ball.innings === innings);
  const lastOver = inInnings.at(-1)!.ball.over;
  const firstOf = (wantedInnings: number, wantedOver: number) =>
    scenes.find(({ ball }) => ball.innings === wantedInnings && ball.over === wantedOver);
  const select = "min-h-11 rounded-xl bg-board px-3 text-base font-semibold";
  return (
    <details className="mt-1">
      <summary className="min-h-11 content-center font-medium text-dust hover:text-chalk">
        Any other ball
      </summary>
      <div className="flex gap-2">
        <select
          aria-label="Innings"
          className={select}
          value={innings}
          onChange={(event) => onPick(firstOf(Number(event.target.value), 1)!)}
        >
          {/* A match that is still on may not have a second innings yet. */}
          {[1, 2]
            .filter((number) => firstOf(number, 1))
            .map((number) => (
              <option key={number} value={number}>
                {getTeam(firstOf(number, 1)!.ball.battingTeamId).name}
              </option>
            ))}
        </select>
        <select
          aria-label="Over"
          className={select}
          value={over}
          onChange={(event) => onPick(firstOf(innings, Number(event.target.value))!)}
        >
          {Array.from({ length: lastOver }, (_, index) => (
            <option key={index} value={index + 1}>
              Over {index + 1}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {inInnings
          .filter(({ ball }) => ball.over === over)
          .map((scene) => (
            <button
              key={scene.ball.seq}
              aria-pressed={scene === picked}
              onClick={() => onPick(scene)}
              className="grid size-11 place-content-center rounded-full aria-pressed:ring-2 aria-pressed:ring-lamp"
            >
              <BallChip label={scene.ball.label} />
            </button>
          ))}
      </div>
    </details>
  );
}

/** On a phone the list scrolls sideways. The ball that is chosen at first must be in view. */
function showPicked(list: HTMLUListElement | null): void {
  const button = list?.querySelector<HTMLElement>("[aria-pressed=true]");
  if (button) list!.scrollLeft = button.offsetLeft - 60;
}

/** India in the real matches, because most fans here are for India. Else the side that bats. */
function heroOf(scene: Scene): Team {
  const sides = sidesOf(scene);
  return (
    sides.find(({ name }) => name === "India") ?? sides.find(({ id }) => id === scene.ball.battingTeamId)!
  );
}

const sidesOf = ({ before }: Scene) => {
  const first = getTeam(before.innings[0]!.battingTeamId);
  return [first, matchOfTeam(first.id).teams.find(({ id }) => id !== first.id)!] as const;
};

function percent(chance: number, isCertain: boolean): number {
  const share = Math.round(chance * 100);
  return isCertain ? share : Math.min(99, Math.max(1, share));
}

function scoreText(state: MatchState): string {
  const { battingTeamId, runs, wickets, legalBalls } = currentInnings(state);
  return `${getTeam(battingTeamId).code} ${runs}/${wickets} (${formatOvers(legalBalls)})`;
}

function resultWords({ playerOut, runs, extraType }: BallMessage): string {
  if (playerOut) return `${shortNameOf(playerOut)} is out`;
  if (runs === 0) return "no run";
  return `${runs} ${runs === 1 ? "run" : "runs"}${extraType ? ` (${EXTRA_NAMES[extraType]})` : ""}`;
}
const EXTRA_NAMES = { wide: "wide", noball: "no-ball", bye: "byes", legbye: "leg-byes" };

function need(state: MatchState): string {
  if (state.target === null) return "";
  const innings = currentInnings(state);
  const balls = 120 - innings.legalBalls;
  return `. ${state.target - innings.runs} needed from ${balls} ${balls === 1 ? "ball" : "balls"}`;
}

function realWords({ ball }: Scene): string {
  if (ball.playerOut) {
    const out = shortNameOf(ball.playerOut);
    return ball.fielder && ball.wicket!.kind === "caught"
      ? `a wicket: ${out}, caught by ${shortNameOf(ball.fielder)}`
      : `a wicket: ${out}`;
  }
  const outcome = outcomeOf(ball);
  const known = CHOICES.find((each) => each.outcome === outcome);
  return known?.words ?? `${ball.runs} ${ball.runs === 1 ? "run" : "runs"} (${ball.label})`;
}

/** A link can point to one changed ball, such as ?ball=2-19.1-161-7&was=6. */
function fromAddress(scenes: Scene[], fallback: Scene): { scene: Scene; outcome: ForcedOutcome | null } {
  const query = new URLSearchParams(location.search);
  const index = scenes.findIndex(({ ball }) => placeOf(ball) === query.get("ball"));
  if (index === -1) return { scene: fallback, outcome: null };
  const outcome = CHOICES.find((each) => each.outcome === query.get("was"))?.outcome ?? null;
  return { scene: scenes[index]!, outcome };
}

function remember({ ball }: Scene, outcome: ForcedOutcome | null): void {
  history.replaceState(null, "", whatIfPath(ball, outcome));
}
