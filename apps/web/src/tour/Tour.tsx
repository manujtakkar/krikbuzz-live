import { useEffect, useRef, useState } from "react";
import { canDraw3d } from "../lib/camera";
import { useStore } from "../lib/store";
import { openTheatre } from "../lib/theatre";
import { closeTour } from "../lib/tour";
import type { Tab } from "../App";
import { SLIDES } from "./slides";

const LAST = SLIDES.length;
/** A finger that moved this far sideways, and more sideways than up or down, wants the next slide. */
const SWIPE_PX = 45;

interface Feature {
  name: string;
  hint: string;
  /** A page, a tab of the match, or something to do. Without one, the feature works by itself. */
  to?: string | { tab: Tab } | (() => void);
}

/** Some slides about what is here, and then a list of everything. */
export default function Tour({ onOpenTab }: { onOpenTab(tab: Tab): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const isList = at === LAST;
  const slide = SLIDES[at];
  const go = (step: number) => setAt((now) => Math.min(LAST, Math.max(0, now + step)));

  useEffect(() => {
    dialog.current?.showModal();
    // Otherwise the first button gets a bright ring, as if it was chosen.
    dialog.current?.focus();
    // The next picture is there before it is needed.
    for (const { picture } of SLIDES) new Image().src = `/tour/${picture}.webp`;
  }, []);

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-labelledby="tour-title"
      onClose={closeTour}
      onKeyDown={({ key }) => {
        if (key === "ArrowRight") go(1);
        if (key === "ArrowLeft") go(-1);
      }}
      onTouchStart={({ touches }) => {
        const finger = touches[0];
        touch.current = finger ? { x: finger.clientX, y: finger.clientY } : null;
      }}
      onTouchEnd={({ changedTouches }) => {
        const finger = changedTouches[0];
        if (!touch.current || !finger) return;
        const x = finger.clientX - touch.current.x;
        const y = finger.clientY - touch.current.y;
        if (Math.abs(x) > SWIPE_PX && Math.abs(x) > 1.5 * Math.abs(y)) go(x < 0 ? 1 : -1);
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-night text-chalk outline-none backdrop:bg-night/80 sm:m-auto sm:h-[min(44rem,calc(100dvh-2rem))] sm:w-[30rem] sm:rounded-3xl sideways:m-0 sideways:h-dvh sideways:w-full sideways:rounded-none"
    >
      <div className="flex h-full flex-col pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-between gap-4 py-2 pr-2 pl-5">
          <p className="flex gap-1.5">
            <span className="sr-only">
              Page {at + 1} of {LAST + 1}
            </span>
            {[...SLIDES, null].map((_, index) => (
              <span
                key={index}
                aria-hidden="true"
                className={`h-1.5 rounded-full transition-[width] ${index === at ? "w-6 bg-lamp" : "w-1.5 bg-line"}`}
              />
            ))}
          </p>
          <button
            onClick={() => dialog.current?.close()}
            className="min-h-11 rounded-full px-4 font-semibold text-dust hover:bg-board hover:text-chalk"
          >
            {isList ? "Close" : "Skip"}
          </button>
        </div>

        {slide ? (
          <div
            key={at}
            className="fade-in flex min-h-0 flex-1 flex-col overflow-y-auto sideways:grid sideways:grid-cols-2 sideways:grid-rows-[100%] sideways:items-center"
          >
            <img
              src={`/tour/${slide.picture}.webp`}
              alt={slide.alt}
              width={960}
              height={720}
              className="mx-4 mt-[max(0px,(100dvh-42rem)/3)] aspect-[4/3] w-auto rounded-2xl bg-pitch ring-1 ring-line sideways:my-0 sideways:mr-0 sideways:max-h-full sideways:max-w-full sideways:justify-self-end"
            />
            <div aria-live="polite" className="px-5 pt-5 pb-3 sideways:pt-0">
              <h2 id="tour-title" className="text-3xl leading-tight">
                {slide.title}
              </h2>
              <p className="mt-2.5 text-lg leading-snug text-dust sideways:text-base">{slide.text}</p>
            </div>
          </div>
        ) : (
          <FeatureList
            onChoose={(to) => {
              dialog.current?.close();
              if (typeof to === "function") to();
              else onOpenTab(to.tab);
            }}
          />
        )}

        <div className="flex items-center gap-3 px-5 pt-2 pb-5 sideways:pb-2">
          {at === 0 ? (
            <button className="btn btn-quiet" onClick={() => setAt(LAST)}>
              All features
            </button>
          ) : (
            <button className="btn btn-quiet" onClick={() => go(-1)}>
              Back
            </button>
          )}
          <button className="btn flex-1" onClick={() => (isList ? dialog.current?.close() : go(1))}>
            {isList ? "Watch the match" : "Next"}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function FeatureList({ onChoose }: { onChoose(to: Exclude<Feature["to"], string | undefined>): void }) {
  const has3d = useStore(canDraw3d);
  const groups: { title: string; features: Feature[] }[] = [
    {
      title: "Watch",
      features: [
        { name: "Live match", hint: "Score, 3D stadium and every ball", to: { tab: "Live" } },
        ...(has3d
          ? [{ name: "Full screen", hint: "3D, 9D with the motion of your phone, and VR", to: openTheatre }]
          : []),
        { name: "Highlights", hint: "The balls that changed the match", to: "/highlights/demo" },
        { name: "The 2024 final again", hint: "A real match, ball by ball", to: "/m/ind-sa-2024" },
      ],
    },
    {
      title: "Play",
      features: [
        { name: "Predict", hint: "Runs of the next over, points and a leaderboard", to: { tab: "Predict" } },
        { name: "Play with friends", hint: "A room with a QR code and a big screen", to: "/room" },
        { name: "What if?", hint: "Change one ball and play the match on", to: "/what-if" },
        { name: "Fan chat", hint: "AI keeps abuse out", to: { tab: "Chat" } },
      ],
    },
    {
      title: "Know more",
      features: [
        { name: "Ask the match", hint: "Type or speak a question", to: { tab: "Ask" } },
        { name: "Scorecard", hint: "Batting, bowling and charts", to: { tab: "Scorecard" } },
        { name: "Players", hint: "Cards that turn over", to: { tab: "Players" } },
        { name: "Real matches", hint: "Live scores and series", to: "/matches" },
        { name: "Stats and rankings", hint: "Players and teams of real T20 cricket", to: "/stats" },
        { name: "Find a player", hint: "Careers from ball-by-ball data", to: "/search" },
      ],
    },
    {
      title: "Always there",
      features: [
        { name: "Two languages", hint: "Tap हिन्दी for Hindi commentary" },
        { name: "Listen", hint: "Commentary as radio, with the button above the ground" },
        { name: "Wicket alerts", hint: "A message when a wicket falls. Switch it on in the menu" },
        { name: "Bad network", hint: "Every ball you missed comes back. The scorecard opens offline" },
        { name: "Test it yourself", hint: "Send in 50 fans, or cut your own connection", to: "/proof" },
      ],
    },
  ];
  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby="tour-title"
      className="fade-in min-h-0 flex-1 overflow-y-auto px-5 pb-3"
    >
      <h2 id="tour-title" className="text-3xl leading-tight">
        All features
      </h2>
      <p className="mt-1 text-dust">Tap one to open it. This list is also in the menu.</p>
      {groups.map(({ title, features }) => (
        <section key={title} className="mt-5">
          <h3 className="text-lg text-lamp">{title}</h3>
          <ul className="mt-1.5 grid gap-1.5 sideways:grid-cols-2">
            {features.map(({ name, hint, to }) => (
              <li key={name}>
                <Row to={to} onChoose={onChoose}>
                  <span className="min-w-0">
                    <span className="block leading-tight font-semibold">{name}</span>
                    <span className="block text-sm leading-snug text-dust">{hint}</span>
                  </span>
                </Row>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Row(props: {
  to: Feature["to"];
  onChoose(to: Exclude<Feature["to"], string | undefined>): void;
  children: React.ReactNode;
}) {
  const { to, onChoose, children } = props;
  if (to === undefined) return <div className="px-3.5 py-2">{children}</div>;
  const look =
    "flex min-h-13 w-full items-center justify-between gap-3 rounded-2xl bg-pitch px-3.5 py-2 text-left hover:bg-board";
  const inside = (
    <>
      {children}
      <span aria-hidden="true" className="text-xl text-dust">
        ›
      </span>
    </>
  );
  return typeof to === "string" ? (
    <a href={to} onClick={closeTour} className={look}>
      {inside}
    </a>
  ) : (
    <button onClick={() => onChoose(to)} className={look}>
      {inside}
    </button>
  );
}
