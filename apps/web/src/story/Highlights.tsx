import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  bestPlayer,
  chanceIn,
  currentInnings,
  formatOvers,
  getPlayer,
  getTeam,
  highlightsOf,
  shortNameOf,
  type BallMessage,
  type MatchState,
  type Scene,
} from "@krikbuzz/shared";
import { CrowdSound } from "../lib/crowdSound";
import { MATCH } from "../lib/currentMatch";
import { HIT_AT, planPlay, SHOUTS } from "../lib/ground";
import {
  chooseLanguage,
  findEnglishVoice,
  findHindiVoice,
  languageStore,
  lineOf,
  radioLanguage,
} from "../lib/language";
import { useStore } from "../lib/store";
import { canSpeak, stopSpeaking, voiceStore } from "../lib/voice";
import type { CameraView } from "../stadium/scene";
import { lengthOf } from "./film";
import { drawShareCard, figuresOf, shareCard, type CardFacts } from "./shareCard";
import { StoryStage } from "./StoryStage";
import { Tag } from "./StoryApp";

const COUNT = 8;
/** A line that is still being read may finish, but not for ever. */
const LONGEST_WAIT_MS = 4_000;

/** A minute of the match in slow motion, with its commentary, and at the end the player who mattered most. */
export function Highlights({ scenes }: { scenes: Scene[] }) {
  const clips = useMemo(() => highlightsOf(MATCH.id, scenes, COUNT), [scenes]);
  /** Null before the start. After the last clip it is the number of clips. */
  const [index, setIndex] = useState<number | null>(null);
  const [hasSound, setHasSound] = useState(true);
  const language = useStore(languageStore);
  const crowd = useRef<CrowdSound | null>(null);
  const isPlaying = index !== null && index < clips.length;
  const clip = clips[Math.min(index ?? 0, clips.length - 1)]!;
  const { ball, before, after } = clip;
  const [seenSeq, setSeenSeq] = useState<number | null>(null);
  const isSeen = index !== null && seenSeq === ball.seq;

  useEffect(() => {
    if (!isPlaying) return;
    const { endsAt } = planPlay(ball);
    const length = lengthOf(ball, true);
    const seenAt = length - 1_500;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number, work: () => void) => timers.push(setTimeout(work, ms));
    const goOn = (waited: number) => {
      const isTalking = canSpeak && speechSynthesis.speaking && waited < LONGEST_WAIT_MS;
      if (isTalking) return wait(250, () => goOn(waited + 250));
      setIndex((now) => (now === null ? now : now + 1));
    };
    crowd.current?.play({ ...planPlay(ball), endsAt: Math.max(endsAt, seenAt) });
    wait(seenAt, () => setSeenSeq(ball.seq));
    wait(HIT_AT + 900, () => crowd.current && read(ball));
    wait(length, () => goOn(0));
    return () => {
      timers.forEach(clearTimeout);
      stopSpeaking();
    };
  }, [ball, isPlaying]);

  const silence = useCallback(() => {
    crowd.current?.stop();
    crowd.current = null;
    stopSpeaking();
  }, []);
  useEffect(() => silence, [silence]);

  /** Browsers allow sound only after a tap, so this must be called from one. */
  function start(withSound: boolean) {
    silence();
    if (withSound && "AudioContext" in window) crowd.current = new CrowdSound();
    setSeenSeq(null);
    setIndex(0);
  }
  function toggleSound() {
    if (hasSound) silence();
    else if (isPlaying && "AudioContext" in window) crowd.current = new CrowdSound();
    setHasSound(!hasSound);
  }

  const isDone = index !== null && index >= clips.length;
  useEffect(() => {
    if (isDone) silence();
  }, [isDone, silence]);
  const line = lineOf(ball, language);
  const { moment } = planPlay(ball);
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <div className="px-4 lg:px-0">
        <h1 className="loud text-4xl leading-none">Highlights</h1>
        <p className="mt-1.5 text-lg leading-snug text-dust">
          {MATCH.title}, in {clips.length} balls that changed it
        </p>
      </div>
      {isDone ? (
        <BestPlayer scenes={scenes} onAgain={() => start(hasSound)} />
      ) : (
        <>
          <div>
            <StoryStage
              ball={ball}
              state={isSeen ? after : before}
              isMoving={isPlaying}
              isSlow
              camera={cameraFor(ball, index ?? 0)}
            >
              {index === null ? (
                <div className="absolute inset-0 grid place-content-center bg-night/45">
                  <button
                    className="btn flex items-center gap-2 px-7! text-xl shadow-2xl"
                    onClick={() => start(hasSound)}
                  >
                    <svg viewBox="0 0 20 20" className="size-6" fill="currentColor" aria-hidden="true">
                      <path d="M6 3.500v13l10-6.500z" />
                    </svg>
                    Play the highlights
                  </button>
                </div>
              ) : (
                <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 lg:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <Tag>Slow motion</Tag>
                    <Tag>{scoreText(isSeen ? after : before)}</Tag>
                  </div>
                  {isSeen && (
                    <div className="fade-in flex items-end justify-between gap-3">
                      <p
                        className="loud text-5xl leading-none text-lamp drop-shadow-[0_3px_0_var(--color-night)] lg:text-8xl"
                        aria-hidden="true"
                      >
                        {moment ? SHOUTS[language][moment] : ""}
                      </p>
                      <Swing clip={clip} />
                    </div>
                  )}
                </div>
              )}
            </StoryStage>
            <div
              className="flex gap-1 px-4 pt-3 lg:px-0"
              role="img"
              aria-label={index === null ? `${clips.length} clips` : `Clip ${index + 1} of ${clips.length}`}
            >
              {clips.map((each, at) => (
                <span
                  key={each.ball.seq}
                  className={`h-1.5 flex-1 rounded-full ${index !== null && at <= index ? "bg-lamp" : "bg-board"}`}
                />
              ))}
            </div>
          </div>
          <div className="grid gap-3 px-4 lg:px-0">
            <p className="numeric min-h-20 text-xl leading-snug" aria-live="polite">
              {index !== null && (
                <>
                  <span className="block text-base font-semibold text-dust">
                    {getTeam(ball.battingTeamId).name}, {ball.ballNumber}. {shortNameOf(ball.bowler)} to{" "}
                    {shortNameOf(ball.batter)}
                  </span>
                  {isSeen && <span className="fade-in block">{line?.text}</span>}
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-quiet" aria-pressed={hasSound} onClick={toggleSound}>
                Sound {hasSound ? "on" : "off"}
              </button>
              <button
                className="btn btn-quiet"
                lang={language === "en" ? "hi" : "en"}
                onClick={() => chooseLanguage(language === "en" ? "hi" : "en")}
              >
                {language === "en" ? "हिन्दी" : "English"}
              </button>
              {isPlaying && (
                <button className="btn btn-quiet" onClick={() => setIndex(index + 1)}>
                  Next
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Behind the bowler for stumps that fly, and from television's place for balls that travel. */
function cameraFor(ball: BallMessage, index: number): CameraView {
  const kind = ball.wicket?.kind;
  if (kind === "bowled" || kind === "lbw" || kind === "stumped") return index % 2 === 0 ? "bowler" : "batter";
  return "tv";
}

/** How this ball moved the match. */
function Swing({ clip: { ball, before, after } }: { clip: Scene }) {
  const team = getTeam(ball.battingTeamId);
  const share = (state: MatchState) => {
    const first = chanceIn(MATCH.id, state);
    const chance = Math.round((ball.innings === 1 ? first : 1 - first) * 100);
    return state.result ? chance : Math.min(99, Math.max(1, chance));
  };
  return (
    <p className="numeric rounded-2xl bg-night/85 px-3 py-2 text-right leading-tight">
      <span className="block text-xs text-dust lg:text-sm">{team.name} win chance</span>
      <span className="text-lg font-semibold lg:text-2xl">
        {share(before)}% → {share(after)}%
      </span>
    </p>
  );
}

function read(ball: BallMessage): void {
  if (!canSpeak) return;
  const voices = voiceStore.get();
  const line = lineOf(ball, radioLanguage(languageStore.get(), voices));
  if (!line) return;
  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(line.text);
  speech.lang = line.language === "hi" ? "hi-IN" : "en-IN";
  speech.voice = line.language === "hi" ? findHindiVoice(voices) : findEnglishVoice(voices);
  speechSynthesis.speak(speech);
}

function scoreText(state: MatchState): string {
  const { battingTeamId, runs, wickets, legalBalls } = currentInnings(state);
  return `${getTeam(battingTeamId).code} ${runs}/${wickets} (${formatOvers(legalBalls)})`;
}

function BestPlayer({ scenes, onAgain }: { scenes: Scene[]; onAgain(): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [note, setNote] = useState("");
  const facts = useMemo((): CardFacts => {
    const { playerId, teamId, share } = bestPlayer(MATCH.id, scenes)!;
    const { result, innings } = scenes.at(-1)!.after;
    return {
      name: getPlayer(playerId).name,
      teamId,
      figures: figuresOf(playerId, innings),
      percent: Math.round(share * 100),
      result: result!.text,
    };
  }, [scenes]);
  useEffect(() => {
    void document.fonts.load("italic 900 40px 'Archivo Variable'").then(
      () => canvas.current && drawShareCard(canvas.current, facts),
      () => canvas.current && drawShareCard(canvas.current, facts),
    );
  }, [facts]);
  const team = getTeam(facts.teamId).name;
  return (
    <section
      aria-labelledby="best-title"
      className="grid items-center gap-5 px-4 sm:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:px-0"
    >
      <canvas ref={canvas} width={1080} height={1350} className="w-full rounded-3xl" aria-hidden="true" />
      <div className="grid gap-3">
        <h2 id="best-title" className="loud text-4xl leading-none">
          {facts.name}
        </h2>
        <p className="text-lg">Our player of the match. {facts.figures.join(", ")}.</p>
        <p className="leading-snug text-dust">
          We add up how much each ball moved the win chance. {facts.name} raised {team}&rsquo;s by{" "}
          {facts.percent} points, more than anybody else on the winning side.
          {MATCH.record && " This is our own count, not the official award."}
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => void shareCard(canvas.current!, facts).then(setNote)}>
            Share this card
          </button>
          <button className="btn btn-quiet" onClick={onAgain}>
            Play again
          </button>
          <a className="btn btn-quiet grid place-content-center" href={`/what-if/${MATCH.id}`}>
            Change a ball
          </a>
        </div>
        <p role="status" className="min-h-6 text-sm text-dust">
          {note}
        </p>
      </div>
    </section>
  );
}
